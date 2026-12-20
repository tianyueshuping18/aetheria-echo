#!/usr/bin/env node
/**
 * tools/shot.mjs — 单张截图 CLI（headless chrome + CDP，零依赖）
 *
 *   node tools/shot.mjs <url> <out.png> [width] [height] [evalScript]
 *
 * 例：
 *   node tools/shot.mjs http://127.0.0.1:8787/ shots/home.png
 *   node tools/shot.mjs http://127.0.0.1:8787/ shots/home.png 1440 900 "AE.debug.start()"
 *
 * 行为：启动 chrome → 等 3s（让 rAF / 首帧 / 字体稳定）→ 可选执行 evalScript →
 *      截图 → 关闭 chrome 与临时 profile。
 * 保护：整条命令 30s 硬超时（退出码 3）、任何异常退出码 1、超时也会先尽力关 chrome。
 */

import { launch, sleep, freePort } from '../test/cdp.mjs';
import path from 'node:path';

const HARD_TIMEOUT = 30000;
const WAIT_MS = 3000;

const [url, out, w, h, script] = process.argv.slice(2);

if (!url || !out) {
  console.error('用法: node tools/shot.mjs <url> <out.png> [width] [height] [evalScript]');
  process.exit(2);
}

const width = Number(w) > 0 ? Math.round(Number(w)) : 1280;
const height = Number(h) > 0 ? Math.round(Number(h)) : 720;

let cdp = null;
let finished = false;

const watchdog = setTimeout(async () => {
  if (finished) return;
  finished = true;
  console.error(`FAIL: shot.mjs 超过 ${HARD_TIMEOUT}ms 硬超时，强制退出`);
  try {
    if (cdp) await Promise.race([cdp.close(), sleep(3000)]);
  } catch {
    /* ignore */
  }
  process.exit(3);
}, HARD_TIMEOUT);
watchdog.unref?.();

try {
  const port = await freePort(); // 避开并行跑的其他实例
  const t0 = Date.now();
  cdp = await launch({ port, url, width, height, headless: true });
  const launched = Date.now() - t0;

  await sleep(WAIT_MS);

  let evalResult;
  if (script && script.trim()) {
    evalResult = await cdp.eval(script);
  }

  const shot = await cdp.screenshot(out);

  const errs = cdp.consoleErrors();
  const shownPath = path.isAbsolute(out) ? shot.path : path.relative(process.cwd(), shot.path);
  console.log(
    `OK ${shownPath} ${shot.bytes}B ${width}x${height} ` +
      `(launch ${launched}ms, total ${Date.now() - t0}ms)`,
  );
  if (evalResult !== undefined) {
    let shown;
    try {
      shown = JSON.stringify(evalResult);
    } catch {
      shown = String(evalResult);
    }
    console.log(`eval → ${String(shown).slice(0, 800)}`);
  }
  if (errs.length) {
    console.log(`页面错误 ${errs.length} 条（不影响截图）：`);
    for (const e of errs.slice(0, 10)) console.log(`  [${e.kind}] ${e.text.slice(0, 300)}`);
  }

  finished = true;
  clearTimeout(watchdog);
  await cdp.close();
  process.exit(0);
} catch (e) {
  finished = true;
  clearTimeout(watchdog);
  console.error(`FAIL: ${e && e.message ? e.message : e}`);
  console.error(`  url=${url} out=${out} viewport=${width}x${height}`);
  try {
    if (cdp) await Promise.race([cdp.close(), sleep(3000)]);
  } catch {
    /* ignore */
  }
  process.exit(1);
}
