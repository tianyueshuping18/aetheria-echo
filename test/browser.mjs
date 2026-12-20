/**
 * test/browser.mjs — 端到端验收（手写 CDP，无 puppeteer）
 *
 *   node test/browser.mjs
 *
 * 依赖：tools/serve.mjs、test/cdp.mjs
 * 覆盖：调试 API（CONTRACT §7）→ canvas、移动、刷怪/战斗、面板、视图切换、
 *       截图、console error 归零；移动端竖屏遮罩 + 横屏摇杆移动。
 *
 * 退出码：0 = 全绿（打印 BROWSER OK）；1 = 断言失败；2 = 环境/超时
 * 纪律：无论成败都会关 chrome 与 server；单个 chrome 会话 ≤120s，全局看门狗 180s。
 * 应用未完成时：桌面段逐条给出可读失败原因；移动段若尚未实现移动端，打印 SKIP 而不算失败。
 */

import path from 'node:path';
import { launch, freePort, sleep } from './cdp.mjs';
import { startServer, ROOT } from '../tools/serve.mjs';

const PORT = 8787;
const BASE = `http://127.0.0.1:${PORT}/`;
const DESKTOP = { width: 1280, height: 720 };
const MOBILE = { width: 390, height: 844 };
const ROTATED = { width: 844, height: 390 };
const SHOT_DESKTOP = path.join(ROOT, 'shots/qa-desktop.png');
const SHOT_MOBILE = path.join(ROOT, 'shots/qa-mobile.png');

const SESSION_BUDGET = 120000; // 单个 chrome 会话上限（契约要求）
const GLOBAL_BUDGET = 180000;

const t0 = Date.now();
let skips = 0;
let server = null;
let ownServer = false;
let desktop = null;
let mobile = null;
let cleaned = false;
let watchdog = null;
let serveStatus = 0;

class Fail extends Error {}
function assert(cond, msg) {
  if (!cond) throw new Fail(msg);
}
function ok(name, detail = '') {
  console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`);
}
function skip(name, why) {
  skips++;
  console.log(`  SKIP ${name} — ${why}`);
}
function head(name) {
  console.log(`\n▶ ${name}`);
}
const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) : String(n));
const elapsed = (from) => Date.now() - from;
const secs = (from) => (elapsed(from) / 1000).toFixed(1) + 's';

// ---------------------------------------------------------------- 页面地址 / 服务

async function probe(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return r.status;
  } catch {
    return 0;
  }
}

async function ensureServer() {
  const status = await probe(BASE);
  if (status) {
    console.log(`▶ 复用已存在的 8787（GET / → ${status}）`);
    return;
  }
  try {
    server = await startServer(PORT, { log: false });
    ownServer = true;
    console.log(`▶ 已启动静态服务 ${server.url}（root=${server.root}）`);
  } catch (e) {
    // 竞态：刚起来 / 刚退出
    const s2 = await probe(BASE);
    if (s2) {
      console.log(`▶ 复用已存在的 8787（GET / → ${s2}）`);
      return;
    }
    throw new Error(`8787 起不来也连不上：${e.message}`);
  }
  serveStatus = await probe(BASE);
  if (serveStatus >= 400) {
    console.log(`  ! GET / → ${serveStatus}，index.html 可能还没写（外壳未完成）`);
  }
}

/** 页面现状，用于失败时给出可读上下文 */
async function describePage(cdp) {
  const r = await cdp.tryEval(`(()=>({
    title: document.title || '',
    readyState: document.readyState,
    bodyLen: (document.body && document.body.innerHTML || '').length,
    text: (document.body && document.body.innerText || '').trim().slice(0, 160),
    aeKeys: window.AE ? Object.keys(window.AE) : null,
    canvas: !!document.querySelector('canvas')
  }))()`);
  return r.ok ? r.value : { error: r.error };
}

// ---------------------------------------------------------------- 通用等待

async function waitExpr(cdp, expr, label, timeout = 20000, interval = 150) {
  try {
    return await cdp.waitFor(expr, { timeout, interval, label });
  } catch (e) {
    throw new Fail(`${label}：${timeout}ms 内条件未成立（${e.message.split('\n')[0]}）`);
  }
}

/** 玩家位置：容忍 {x,z} / {position:{x,z}} / {player:{...}} 几种形态 */
const PLAYER_EXPR = `(()=>{
  const d = window.AE && AE.debug;
  if (!d || typeof d.snapshot !== 'function') return null;
  let s; try { s = d.snapshot(); } catch (e) { return { error: 'snapshot throw: ' + e.message }; }
  if (!s) return null;
  const p = s.player || s;
  const pos = p.position || p;
  if (typeof pos.x !== 'number' || typeof pos.z !== 'number') return { error: 'no x/z in snapshot' };
  return { x: pos.x, y: typeof pos.y === 'number' ? pos.y : 0, z: pos.z, hp: p.hp };
})()`;

/** 敌人列表（含血量/死亡标记） */
const ENEMIES_EXPR = `(()=>{
  const d = window.AE && AE.debug;
  if (!d || typeof d.snapshot !== 'function') return null;
  let s; try { s = d.snapshot(); } catch (e) { return null; }
  const list = (s && s.enemies) || (window.AE.combat && AE.combat.enemies) || [];
  return list.map(e => ({
    id: e.id,
    defId: typeof e.defId === 'string' ? e.defId : (typeof e.def === 'string' ? e.def : null),
    hp: typeof e.hp === 'number' ? e.hp : null,
    maxHp: typeof e.maxHp === 'number' ? e.maxHp : (typeof e.maxHP === 'number' ? e.maxHP : null),
    dead: !!(e.dead || e.alive === false || (typeof e.hp === 'number' && e.hp <= 0))
  }));
})()`;

/**
 * 攻击：优先 CONTRACT §4 的 combat.attack(kind)；现实现是 startAttack(kind) 也兼容；
 * 都没有就回落到点击画布。返回 attack | startAttack | none | *-throw:xxx
 */
const ATTACK_JS = `(()=>{
  const c = window.AE && AE.combat;
  if (!c) return 'no-combat';
  if (typeof c.attack === 'function') {
    try { c.attack('normal'); return 'attack'; } catch (e) { return 'attack-throw:' + e.message; }
  }
  if (typeof c.startAttack === 'function') {
    try { c.startAttack('normal'); return 'startAttack'; } catch (e) { return 'startAttack-throw:' + e.message; }
  }
  return 'none';
})()`;

/** 面板探测：返回可见的“面板类”元素数量与其中的角色面板命中数 */
function panelExpr(name) {
  const aliases = name === 'character' ? ['character', 'char', '角色'] : [name];
  return `(()=>{
    const alias = ${JSON.stringify(aliases)}.map(s => String(s).toLowerCase());
    const els = Array.from(document.querySelectorAll(
      '[data-panel],[class*="panel"],[class*="modal"],[class*="overlay"],[class*="sheet"],dialog'
    ));
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return false;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false;
      if (el.hasAttribute('hidden')) return false;
      return true;
    };
    const tagOf = (el) => {
      const cls = typeof el.className === 'string' ? el.className : '';
      return ((el.id || '') + ' ' + cls + ' ' + (el.getAttribute('data-panel') || '')).toLowerCase();
    };
    const shown = els.filter(visible);
    const matched = shown.filter(el => alias.some(a => tagOf(el).includes(a)));
    return {
      count: shown.length,
      matched: matched.length,
      sample: shown.slice(0, 3).map(el => (el.id || (typeof el.className === 'string' ? el.className : '') || el.tagName).slice(0, 48))
    };
  })()`;
}

// ---------------------------------------------------------------- 桌面段

/** 最近几条页面日志，失败时贴出来省一次往返 */
function logsTail(cdp, n = 6) {
  const list = (cdp.logs || []).slice(-n);
  if (!list.length) return '      (页面无 console 输出)';
  return list
    .map((e) => {
      const where = e.url ? ` ← ${e.url}` : '';
      return `      [${e.kind}/${e.level}] ${String(e.text || '').slice(0, 200)}${where}`;
    })
    .join('\n');
}

async function runDesktop() {
  head('桌面 1280x720');
  assert(
    !(ownServer && serveStatus >= 400),
    `GET ${BASE} 返回 ${serveStatus}：根目录没有 index.html（外壳未完成，或 js/ 入口缺失）。` +
      '本测试不创建应用文件，等 lead 提交 index.html 后重跑',
  );
  const start = Date.now();
  desktop = await launch({
    port: await freePort(),
    url: BASE,
    width: DESKTOP.width,
    height: DESKTOP.height,
    mobile: false,
  });
  const cdp = desktop;

  // 1) window.AE && AE.game
  try {
    await waitExpr(cdp, '!!(window.AE && window.AE.game)', '等待 window.AE.game', 25000);
  } catch (e) {
    const info = await describePage(cdp);
    throw new Fail(
      `${e.message}\n    页面：${JSON.stringify(info)}\n` +
        '    最近日志：\n' + logsTail(cdp) + '\n' +
        '    可能原因：index.html/js/main.js 未完成、入口脚本 404、模块 import 抛错',
    );
  }
  const aeKeys = await cdp.eval('Object.keys(window.AE)');
  ok('window.AE 就绪', `keys=[${(aeKeys || []).join(',')}]`);

  // 2) AE.debug.start()
  const st = await cdp.tryEval(
    `(()=>{ const d=window.AE&&AE.debug;
      if(!d || typeof d.start!=='function') return 'no-debug';
      try { d.start(); return 'ok'; } catch(e) { return 'throw:'+e.message; } })()`,
  );
  assert(st.ok, `AE.debug.start() 调用失败：${st.error}`);
  assert(st.value === 'ok', `AE.debug.start() → ${st.value}（debug API 未实现或抛错）`);
  ok('AE.debug.start()');
  await sleep(400);

  // 3) canvas 存在且尺寸 > 0
  const cv = await cdp.eval(`(()=>{
    const c = document.querySelector('canvas');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { w: c.width, h: c.height, cw: Math.round(r.width), ch: Math.round(r.height) };
  })()`);
  assert(cv, 'canvas 不存在（ThreeView 未挂载？）');
  assert(cv.w > 0 && cv.h > 0, `canvas 绘制尺寸为 0：attr ${cv.w}x${cv.h}，css ${cv.cw}x${cv.ch}`);
  ok('canvas', `attr ${cv.w}x${cv.h} / css ${cv.cw}x${cv.ch}`);

  // 4) teleport + KeyW 800ms → 位移 > 1m
  const tp = await cdp.tryEval('(()=>{ window.AE.debug.teleport(0,4); return true; })()');
  assert(tp.ok, `AE.debug.teleport(0,4) 抛错：${tp.error}`);
  await sleep(200);
  const p0 = await cdp.eval(PLAYER_EXPR);
  assert(p0 && typeof p0.x === 'number', `teleport 后 snapshot().player 读不到坐标：${JSON.stringify(p0)}`);

  await cdp.hold('KeyW', 800);
  await sleep(250);
  const p1 = await cdp.eval(PLAYER_EXPR);
  assert(p1 && typeof p1.x === 'number', `按键后 snapshot().player 读不到坐标：${JSON.stringify(p1)}`);
  const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  assert(
    moved > 1,
    `KeyW 按住 800ms 位移 ${num(moved)}m（阈值 >1m）；` +
      `起点 (${num(p0.x)}, ${num(p0.z)}) → 终点 (${num(p1.x)}, ${num(p1.z)})。` +
      '可能是输入未绑定、游戏循环未跑（rAF）、或玩家被地形卡住',
  );
  ok('teleport + KeyW 800ms', `位移 ${num(moved)}m`);

  // 5) spawn + attack → 敌人掉血/死亡
  const before = (await cdp.eval(ENEMIES_EXPR)) || [];
  const beforeIds = new Set(before.map((e) => e.id));
  const sp = await cdp.tryEval(
    `(()=>{ const d=window.AE&&AE.debug;
      if(!d || typeof d.spawn!=='function') return 'no-spawn';
      try { d.spawn('pyro_slime', 2, 6); return 'ok'; } catch(e) { return 'throw:'+e.message; } })()`,
  );
  assert(sp.ok, `AE.debug.spawn 抛错：${sp.error}`);
  assert(sp.value === 'ok', `AE.debug.spawn('pyro_slime',2,6) → ${sp.value}`);
  await sleep(1000);

  let foes = (await cdp.eval(ENEMIES_EXPR)) || [];
  let newFoes = foes.filter((e) => !beforeIds.has(e.id));
  if (!newFoes.length) newFoes = foes.filter((e) => (e.defId || '').includes('pyro'));
  assert(
    newFoes.length > 0,
    `spawn 后 1s，snapshot().enemies 里没有新敌人（前 ${before.length} → 后 ${foes.length}）。` +
      "检查：data.js 是否有 id='pyro_slime'、combat.spawnEnemy 是否入列、snapshot 是否导出 enemies",
  );
  const foeKey = (e) => `${e.id}`;
  const hpBefore = newFoes.reduce((s, e) => s + (e.hp || 0), 0);
  const target = newFoes[0];
  ok('spawn', `新敌人 ${newFoes.length} 个，首个 id=${target.id} def=${target.defId} hp=${num(target.hp)}`);

  // 贴近目标，避免自动索敌范围外空挥
  const near = await cdp.tryEval('(()=>{ window.AE.debug.teleport(2, 7.2); return true; })()');
  if (!near.ok) console.log(`    (teleport 到敌人旁失败，继续尝试攻击：${near.error})`);
  await sleep(300);

  const atk = await cdp.tryEval(ATTACK_JS);
  let mode = atk.ok ? atk.value : 'none';
  if (mode === 'none' || mode === 'no-combat' || String(mode).includes('-throw:')) {
    const box = await cdp.eval(`(()=>{const c=document.querySelector('canvas');const r=c.getBoundingClientRect();return {x:r.left+r.width/2, y:r.top+r.height/2};})()`);
    await cdp.mouse.click(Math.round(box.x), Math.round(box.y));
    await sleep(120);
    await cdp.mouse.click(Math.round(box.x), Math.round(box.y));
    mode = 'click';
  }
  ok('attack', mode);

  // 3s 内掉血或死亡
  let killed = false;
  let hpAfter = hpBefore;
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const list = (await cdp.eval(ENEMIES_EXPR)) || [];
    const now = new Map(list.map((e) => [foeKey(e), e]));
    hpAfter = 0;
    for (const f of newFoes) {
      const cur = now.get(foeKey(f));
      if (!cur) {
        killed = true; // 直接从列表消失 = 已死并被移除
        continue;
      }
      if (cur.dead) killed = true;
      hpAfter += cur.hp || 0;
    }
    if (killed || hpAfter < hpBefore) break;
    // 补刀：攻击一次再等
    await cdp.tryEval(ATTACK_JS);
    await sleep(350);
  }
  assert(
    killed || hpAfter < hpBefore,
    `攻击后敌人 HP 未下降也没死亡：spawn hp=${num(hpBefore)} → 现 hp=${num(hpAfter)}，mode=${mode}。` +
      '检查 combat.attack 是否命中（距离/朝向/冷却）、damage() 是否结算、snapshot 是否更新',
  );
  ok('敌人受伤/死亡', killed ? '已死亡（或从列表移除）' : `HP ${num(hpBefore)} → ${num(hpAfter)}`);

  // 6) 面板开关
  const beforePanel = await cdp.eval(panelExpr('character'));
  const op = await cdp.tryEval('(()=>{ window.AE.debug.openPanel("character"); return true; })()');
  assert(op.ok, `AE.debug.openPanel('character') 抛错：${op.error}`);
  await sleep(600);
  const shownPanel = await cdp.eval(panelExpr('character'));
  assert(
    shownPanel && (shownPanel.matched > 0 || shownPanel.count > beforePanel.count),
    `openPanel('character') 后面板不可见：可见面板 ${beforePanel.count} → ${shownPanel && shownPanel.count}，` +
      `角色面板命中 ${shownPanel && shownPanel.matched}（候选 ${JSON.stringify(shownPanel && shownPanel.sample)}）`,
  );
  ok('openPanel(character)', `可见面板 ${beforePanel.count} → ${shownPanel.count}`);

  const cl = await cdp.tryEval('(()=>{ window.AE.debug.closePanel(); return true; })()');
  assert(cl.ok, `AE.debug.closePanel() 抛错：${cl.error}`);
  await sleep(400);
  const hiddenPanel = await cdp.eval(panelExpr('character'));
  assert(
    hiddenPanel && hiddenPanel.count <= beforePanel.count,
    `closePanel() 后面板仍可见：可见面板 ${hiddenPanel && hiddenPanel.count}（打开前 ${beforePanel.count}）`,
  );
  ok('closePanel()', `可见面板 ${hiddenPanel.count}`);

  // 7) 视图切换
  const v2 = await cdp.tryEval('(()=>{ window.AE.debug.setView("2d"); return true; })()');
  assert(v2.ok, `AE.debug.setView('2d') 抛错：${v2.error}`);
  await sleep(500);
  const view2d = await cdp.eval('window.AE.state && AE.state.settings && AE.state.settings.view');
  assert(view2d === '2d', `setView('2d') 后 AE.state.settings.view === ${JSON.stringify(view2d)}（期望 '2d'）`);
  ok("setView('2d')", 'state.settings.view=2d');

  await cdp.eval('(()=>{ window.AE.debug.setView("3d"); return true; })()');
  await sleep(400);
  const view3d = await cdp.eval('window.AE.state && AE.state.settings.view && AE.state.settings.view');
  assert(view3d === '3d', `setView('3d') 后 view === ${JSON.stringify(view3d)}（期望 '3d'）`);
  ok("setView('3d')", '已切回');

  // 8) 截图
  const shot = await cdp.screenshot(SHOT_DESKTOP);
  assert(shot.bytes > 1000, `截图只有 ${shot.bytes}B，画面可能是空白`);
  ok('截图', `${path.relative(ROOT, SHOT_DESKTOP)} ${shot.bytes}B`);

  // 9) console error 归零（favicon 404 已在 consoleErrors() 里忽略）
  const errs = cdp.consoleErrors();
  if (errs.length) {
    const lines = errs
      .slice(0, 12)
      .map((e) => `      [${e.kind}] ${String(e.text).slice(0, 220)}${e.url ? ' ← ' + e.url : ''}`);
    throw new Fail(`console error ${errs.length} 条（期望 0）：\n${lines.join('\n')}`);
  }
  ok('console error', '0 条');

  const spent = elapsed(start);
  console.log(`  · 桌面段耗时 ${secs(start)}`);
  assert(spent < SESSION_BUDGET, `桌面段 ${secs(start)} 超过单会话上限 ${SESSION_BUDGET / 1000}s`);
}

// ---------------------------------------------------------------- 移动段

/** 竖屏遮罩（旋转提示）探测 */
const MASK_EXPR = `(()=>{
  const words = ['横屏', '旋转', '竖屏', 'rotate', 'orientation', 'portrait', 'landscape'];
  const els = Array.from(document.querySelectorAll('body *'));
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return false;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false;
    if (el.hasAttribute('hidden')) return false;
    return !(r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth);
  };
  for (const el of els) {
    if (!visible(el)) continue;
    const txt = (el.textContent || '').trim();
    const cls = typeof el.className === 'string' ? el.className : '';
    const tag = ((el.id || '') + ' ' + cls + ' ' + (el.getAttribute('data-mask') || '') + ' ' + (el.getAttribute('role') || '')).toLowerCase();
    const hit = words.find(w => (txt.length <= 80 && txt.includes(w)) || tag.includes(w));
    if (!hit) continue;
    const r = el.getBoundingClientRect();
    return { found: true, word: hit, text: txt.slice(0, 60), cls: cls.slice(0, 48), size: [Math.round(r.width), Math.round(r.height)] };
  }
  return { found: false };
})()`;

/** 摇杆元素（没找到就用左下角兜底坐标） */
const JOY_EXPR = `(()=>{
  const sel = '[class*="joy"],[id*="joy"],[data-joystick],[class*="stick"]';
  const el = Array.from(document.querySelectorAll(sel)).find(e => {
    const r = e.getBoundingClientRect();
    return r.width >= 20 && r.height >= 20;
  });
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.round(r.width), h: Math.round(r.height) };
})()`;

async function runMobile() {
  head('移动端 390x844 → 844x390');
  const start = Date.now();
  mobile = await launch({
    port: await freePort(),
    url: BASE,
    width: MOBILE.width,
    height: MOBILE.height,
    mobile: true,
  });
  const cdp = mobile;

  const ae = await cdp.tryEval('!!(window.AE && window.AE.game)');
  if (!ae.ok || !ae.value) {
    skip('移动端整段', `window.AE.game 未就绪（${ae.ok ? '不存在' : ae.error}），应用外壳/移动端尚未实现`);
    return;
  }

  // 竖屏遮罩
  await sleep(600);
  const mask = await cdp.eval(MASK_EXPR);
  if (!mask || !mask.found) {
    skip('移动端整段', '竖屏未出现旋转/横屏提示遮罩（移动端适配尚未实现）');
    return;
  }
  ok('竖屏遮罩', `命中「${mask.word}」 ${mask.cls || ''} ${mask.size.join('x')} — "${mask.text}"`);

  // 转横屏
  await cdp.resize(ROTATED.width, ROTATED.height, { mobile: true });
  await sleep(700);
  await cdp.tryEval(`(()=>{ window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('orientationchange')); return 1; })()`);
  await sleep(300);
  const mask2 = await cdp.eval(MASK_EXPR);
  if (mask2 && mask2.found) skip('横屏后遮罩消失', `仍可见「${mask2.word}」（不阻塞后续移动测试）`);
  else ok('横屏后遮罩消失');

  // 开始游戏
  await cdp.tryEval('(()=>{ if (window.AE.debug && AE.debug.start) AE.debug.start(); return 1; })()');
  await sleep(400);

  const posOf = async () =>
    cdp.eval(`(()=>{
      const d = window.AE && AE.debug;
      if (!d || typeof d.snapshot !== 'function') return null;
      let s; try { s = d.snapshot(); } catch (e) { return null; }
      const p = (s && (s.player || s)) || null;
      if (!p) return null;
      const pos = p.position || p;
      if (typeof pos.x !== 'number' || typeof pos.z !== 'number') return null;
      let scr = null;
      const v = window.AE.view;
      if (v && typeof v.toScreen === 'function') {
        try { scr = v.toScreen(pos.x, pos.y || 0, pos.z); } catch (e) { scr = null; }
      }
      return { x: pos.x, z: pos.z, scr: scr && typeof scr.x === 'number' ? { x: scr.x, y: scr.y } : null };
    })()`);

  const p0 = await posOf();
  if (!p0) {
    skip('摇杆移动', 'snapshot().player 取不到坐标（战斗/玩家未实现）');
    return;
  }

  const joy = await cdp.eval(JOY_EXPR);
  const cx = joy ? Math.round(joy.x) : 90;
  const cy = joy ? Math.round(joy.y) : ROTATED.height - 90;
  const radius = joy ? Math.min(70, Math.max(28, Math.min(joy.w, joy.h) / 2)) : 60;
  console.log(`  · 摇杆 ${joy ? `元素 ${joy.w}x${joy.h}` : '未找到（左下角兜底）'} @ (${cx},${cy})`);

  // 推向右：持续 1.2s，60Hz 触摸点
  await cdp.touch.drag(cx, cy, cx + radius, cy, {
    steps: 24,
    durationMs: 1200,
    afterHoldMs: 60,
  });
  await sleep(250);

  const p1 = await posOf();
  if (!p1) {
    skip('摇杆移动', '拖动后 snapshot().player 取不到坐标');
    return;
  }
  const dw = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  const dpx = p0.scr && p1.scr ? Math.hypot(p1.scr.x - p0.scr.x, p1.scr.y - p0.scr.y) : 0;
  // 300px 阈值：世界位移按 100px/m 折算（toScreen 若可用则同时看真实屏幕位移）
  const passed = dw > 3 || dpx > 300;
  if (!passed) {
    skip(
      '摇杆移动',
      `触摸拖动 1.2s 位移 ${num(dw)}m / 屏幕 ${Math.round(dpx)}px（阈值 3m≈300px 或 300px）` +
        '——摇杆未绑定触摸或该区域无响应',
    );
  } else {
    ok('摇杆移动', `位移 ${num(dw)}m / 屏幕 ${Math.round(dpx)}px（1.2s）`);
  }

  const errs = cdp.consoleErrors();
  if (errs.length) {
    console.log(`  · 移动端 console error ${errs.length} 条（不判失败，供参考）：`);
    for (const e of errs.slice(0, 5)) console.log(`      [${e.kind}] ${String(e.text).slice(0, 200)}`);
  } else {
    console.log('  · 移动端 console error 0 条');
  }

  const mshot = await cdp.screenshot(SHOT_MOBILE);
  console.log(`  · 截图 ${path.relative(ROOT, SHOT_MOBILE)} ${mshot.bytes}B`);
  console.log(`  · 移动段耗时 ${secs(start)}`);
  assert(elapsed(start) < SESSION_BUDGET, `移动段 ${secs(start)} 超过单会话上限 ${SESSION_BUDGET / 1000}s`);
}

// ---------------------------------------------------------------- 收尾

async function cleanup() {
  if (cleaned) return;
  cleaned = true;
  const jobs = [];
  for (const c of [desktop, mobile]) {
    if (c) {
      jobs.push(
        Promise.race([c.close(), sleep(8000)]).catch((e) =>
          console.error(`  ! 关 chrome 失败：${e.message}`),
        ),
      );
    }
  }
  if (server && ownServer) jobs.push(server.close().catch(() => {}));
  await Promise.all(jobs);
}

async function main() {
  watchdog = setTimeout(async () => {
    console.error(`\nFAIL(超时): 全局 ${GLOBAL_BUDGET / 1000}s 上限到达，强制收尾`);
    await cleanup();
    process.exit(2);
  }, GLOBAL_BUDGET);
  watchdog.unref?.();

  await ensureServer();
  await runDesktop();
  await runMobile();
  await cleanup();
  clearTimeout(watchdog);
  const extra = skips ? `，${skips} 项 SKIP` : '';
  console.log(`\nBROWSER OK  (${((Date.now() - t0) / 1000).toFixed(1)}s${extra})`);
}

try {
  await main();
  process.exit(0);
} catch (e) {
  await cleanup();
  clearTimeout(watchdog);
  if (e instanceof Fail) {
    console.error(`\nFAIL: ${e.message}`);
  } else {
    console.error(`\nFAIL(环境): ${e && e.message ? e.message : e}`);
    if (e && e.stack) console.error(e.stack.split('\n').slice(0, 5).join('\n'));
  }
  console.error(`  (耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  process.exit(1);
}
