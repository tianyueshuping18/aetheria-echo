/**
 * test/cdp.mjs — 极简 Chrome DevTools Protocol 客户端（手写，零依赖，不装 puppeteer）
 *
 * 用法：
 *   import { launch } from './cdp.mjs';
 *   const cdp = await launch({ port: 9333, url: 'http://127.0.0.1:8787/', width: 1280, height: 720 });
 *   await cdp.eval('1 + 1');                 // 3? 不，是 2
 *   await cdp.hold('KeyW', 800);             // 按住 W 800ms
 *   await cdp.mouse.click(640, 360);         // 点画布
 *   await cdp.screenshot('shots/a.png');
 *   console.log(cdp.consoleErrors());        // 页面错误（favicon 404 会被默认忽略）
 *   await cdp.close();
 *
 * 设计约束（见 CONTRACT.md §7/§8）：
 * - headless=new + SwiftShader（WebGL 必须有，故 **不加** --disable-gpu）；
 * - 每条 CDP 命令 15s 超时，超时即 reject，绝不静默挂死；
 * - console / exceptionThrown / Log 域全部收集，供验收脚本判 0 error；
 * - 断连、chrome 崩溃、协议错误都抛可读错误，并附 stderr 尾部。
 */

import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

/** 本机 chromium（playwright 缓存）路径，可用 AE_CHROME 覆盖 */
export const CHROME_PATH =
  process.env.AE_CHROME ||
  '/home/tianyue/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';

/** 缺共享库时的旁路库目录（libnspr4.so 等），可用 AE_CHROME_LIBS 覆盖 */
const LIB_DIR =
  process.env.AE_CHROME_LIBS || path.join(os.homedir(), 'opt/chromelibs/usr/lib/x86_64-linux-gnu');
const FONT_CONF = process.env.AE_FONTS_CONF || path.join(os.homedir(), 'opt/fonts/fonts.conf');

const DEFAULT_CMD_TIMEOUT = 15000;

/** 找一个当前空闲的本地端口（避免并行跑多个 chrome 时撞端口） */
export function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** 组装 chrome 环境：把旁路库目录前置进 LD_LIBRARY_PATH，字体走本地 conf */
function chromeEnv() {
  const env = { ...process.env };
  if (existsSync(LIB_DIR)) {
    env.LD_LIBRARY_PATH = env.LD_LIBRARY_PATH ? `${LIB_DIR}:${env.LD_LIBRARY_PATH}` : LIB_DIR;
  }
  if (existsSync(FONT_CONF)) env.FONTCONFIG_FILE = FONT_CONF;
  return env;
}

function chromeArgs({ port, width, height, headless, profile, mobile }) {
  const args = [
    `--remote-debugging-port=${port}`,
    // Chrome 111+ 校验 WebSocket Origin，node 客户端无 Origin 也要放行
    '--remote-allow-origins=*',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-features=Translate,MediaRouter,OptimizationHints,AcceptCHFrame,WebRtcHideLocalIpsWithMdns',
    '--disable-sync',
    '--hide-scrollbars',
    '--mute-audio',
    '--window-size=' + width + ',' + height,
    `--user-data-dir=${profile}`,
    // WebGL 必须走 SwiftShader；注意：不要加 --disable-gpu
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
  ];
  if (headless) args.unshift('--headless=new');
  if (mobile) args.push('--touch-events=enabled');
  args.push('about:blank');
  return args;
}

async function waitExit(proc, ms) {
  if (proc.exitCode !== null || proc.signalCode) return true;
  return new Promise((res) => {
    const t = setTimeout(() => res(false), ms);
    proc.once('exit', () => {
      clearTimeout(t);
      res(true);
    });
  });
}

/** 轮询 /json/list 找 page target 的 webSocketDebuggerUrl */
async function waitForTarget(port, deadline, stderrTail, proc) {
  let lastErr = 'no result yet';
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(
        `chrome 提前退出（code=${proc.exitCode}），stderr:\n${stderrTail().slice(-1200)}`,
      );
    }
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(1000),
      });
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
      lastErr = `targets=[${list.map((t) => t.type).join(',')}]`;
    } catch (e) {
      lastErr = e.message;
    }
    await sleep(100);
  }
  throw new Error(
    `等待 CDP target 超时（${port}）：${lastErr}\nstderr:\n${stderrTail().slice(-1200)}`,
  );
}

/** console 参数 → 文本 */
function describeArg(a) {
  if (!a) return '';
  if (a.value !== undefined) return typeof a.value === 'string' ? a.value : JSON.stringify(a.value);
  if (a.unserializableValue) return a.unserializableValue;
  if (a.description) return a.description.split('\n')[0];
  return a.type || '?';
}

function describeException(details) {
  if (!details) return 'unknown exception';
  const ex = details.exception;
  const head = ex && ex.description ? ex.description : details.text || 'exception';
  return String(head).split('\n').slice(0, 4).join(' | ');
}

/** CDP code → {key, vk}，够游戏输入用（e.code 才是 keydown 匹配点） */
const KEY_TABLE = {
  Space: { key: ' ', vk: 32 },
  Enter: { key: 'Enter', vk: 13 },
  NumpadEnter: { key: 'Enter', vk: 13 },
  Escape: { key: 'Escape', vk: 27 },
  Tab: { key: 'Tab', vk: 9 },
  Backspace: { key: 'Backspace', vk: 8 },
  ShiftLeft: { key: 'Shift', vk: 16, mods: 8 },
  ShiftRight: { key: 'Shift', vk: 16, mods: 8 },
  ControlLeft: { key: 'Control', vk: 17, mods: 2 },
  ControlRight: { key: 'Control', vk: 17, mods: 2 },
  AltLeft: { key: 'Alt', vk: 18, mods: 1 },
  AltRight: { key: 'Alt', vk: 18, mods: 1 },
  ArrowUp: { key: 'ArrowUp', vk: 38 },
  ArrowDown: { key: 'ArrowDown', vk: 40 },
  ArrowLeft: { key: 'ArrowLeft', vk: 37 },
  ArrowRight: { key: 'ArrowRight', vk: 39 },
  KeyF: { key: 'f', vk: 70 },
  KeyE: { key: 'e', vk: 69 },
  KeyQ: { key: 'q', vk: 81 },
  KeyW: { key: 'w', vk: 87 },
  KeyA: { key: 'a', vk: 65 },
  KeyS: { key: 's', vk: 83 },
  KeyD: { key: 'd', vk: 68 },
  KeyJ: { key: 'j', vk: 74 },
  KeyK: { key: 'k', vk: 75 },
  KeyM: { key: 'm', vk: 77 },
  KeyR: { key: 'r', vk: 82 },
  KeyT: { key: 't', vk: 84 },
  Digit1: { key: '1', vk: 49 },
  Digit2: { key: '2', vk: 50 },
  Digit3: { key: '3', vk: 51 },
  Digit4: { key: '4', vk: 52 },
  Digit5: { key: '5', vk: 53 },
};

function keyInfo(code) {
  if (KEY_TABLE[code]) return KEY_TABLE[code];
  const m = /^Key([A-Z])$/.exec(code);
  if (m) return { key: m[1].toLowerCase(), vk: m[1].charCodeAt(0) };
  const d = /^Digit(\d)$/.exec(code);
  if (d) return { key: d[1], vk: 48 + Number(d[1]) };
  if (/^F\d{1,2}$/.test(code)) return { key: code, vk: 111 + Number(code.slice(1)) }; // F1=112
  return { key: code, vk: 0 };
}

/**
 * 启动 chrome 并连上第一个 page target。
 * @returns {Promise<object>} see bottom `api` shape
 */
export async function launch(opts = {}) {
  const {
    port = 9333,
    url = 'about:blank',
    width = 1280,
    height = 720,
    mobile = false,
    headless = true,
    timeout = DEFAULT_CMD_TIMEOUT, // 单条 CDP 命令超时
    connectTimeout = 30000, // 等 chrome / target 超时
    loadTimeout = 20000, // 等 load 事件超时
    chromePath = CHROME_PATH,
  } = opts;

  if (!existsSync(chromePath)) {
    throw new Error(`找不到 chrome：${chromePath}（用 AE_CHROME 指定）`);
  }

  const profile = await mkdtemp(path.join(os.tmpdir(), 'ae-cdp-'));
  const args = chromeArgs({ port, width, height, headless, profile, mobile });

  const proc = spawn(chromePath, args, {
    env: chromeEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const errLines = [];
  const collect = (chunk) => {
    for (const line of chunk.toString().split('\n')) {
      if (!line.trim()) continue;
      errLines.push(line);
      if (errLines.length > 200) errLines.shift();
    }
  };
  proc.stdout.on('data', collect);
  proc.stderr.on('data', collect);
  const stderrTail = () => errLines.join('\n');

  let ws = null;
  let closed = false;
  let shuttingDown = false;
  let msgId = 0;
  const pending = new Map(); // id -> {resolve, reject, timer, method}
  const logs = []; // 全部 console / log 条目
  const errors = []; // console error / exception / 网络错误
  const loadWaiters = [];

  /** 解析一条 CDP 报文 */
  function onMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.id !== undefined) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) {
        p.reject(new Error(`${p.method} → ${msg.error.message} (code ${msg.error.code})`));
      } else {
        p.resolve(msg.result || {});
      }
      return;
    }
    switch (msg.method) {
      case 'Runtime.consoleAPICalled': {
        const type = msg.params.type || 'log';
        const text = (msg.params.args || []).map(describeArg).join(' ');
        const entry = { kind: 'console', level: type, text, url: null, ts: Date.now() };
        logs.push(entry);
        if (type === 'error' || type === 'assert') errors.push(entry);
        break;
      }
      case 'Runtime.exceptionThrown': {
        const text = describeException(msg.params.exceptionDetails);
        const entry = { kind: 'exception', level: 'error', text, url: null, ts: Date.now() };
        logs.push(entry);
        errors.push(entry);
        break;
      }
      case 'Log.entryAdded': {
        const e = msg.params.entry || {};
        const entry = {
          kind: 'log',
          level: e.level || 'info',
          text: e.text || '',
          url: e.url || null,
          source: e.source || null,
          ts: Date.now(),
        };
        logs.push(entry);
        if (entry.level === 'error') errors.push(entry);
        break;
      }
      case 'Page.loadEventFired':
        while (loadWaiters.length) loadWaiters.shift()(true);
        break;
      case 'Inspector.targetCrashed':
        errors.push({ kind: 'crash', level: 'error', text: 'renderer crashed', url: null });
        break;
      default:
        break;
    }
  }

  /** 发一条 CDP 命令 */
  function send(method, params = {}, opt = {}) {
    if (closed || !ws || ws.readyState !== 1) {
      return Promise.reject(new Error(`CDP 已断开，无法发送 ${method}`));
    }
    const id = ++msgId;
    const ms = opt.timeout || timeout;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP 超时 ${ms}ms：${method}`));
      }, ms);
      pending.set(id, { resolve, reject, timer, method });
      try {
        ws.send(JSON.stringify({ id, method, params }));
      } catch (e) {
        clearTimeout(timer);
        pending.delete(id);
        reject(new Error(`CDP 发送失败 ${method}: ${e.message}`));
      }
    });
  }

  try {
    const target = await waitForTarget(port, Date.now() + connectTimeout, stderrTail, proc);

    // 先建 WebSocket，再在 open 之后发命令
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('WebSocket 握手超时')), timeout);
      ws.addEventListener('open', () => {
        clearTimeout(t);
        resolve();
      });
      ws.addEventListener('error', (e) => {
        clearTimeout(t);
        reject(new Error(`WebSocket 连接失败：${e?.message || 'error'}`));
      });
    });

    ws.addEventListener('message', (ev) => onMessage(typeof ev.data === 'string' ? ev.data : ''));
    ws.addEventListener('close', () => {
      for (const [, p] of pending) {
        clearTimeout(p.timer);
        p.reject(new Error(`CDP 连接已关闭（${p.method} 未完成）`));
      }
      pending.clear();
      closed = true;
    });

    // 域启用
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Log.enable');
    // 键盘/焦点：headless 下 document 默认 not focused，模拟输入会丢
    try {
      await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    } catch {
      /* 老版本 chrome 不支持，忽略 */
    }
    await applyViewport({ width, height, mobile });

    // 导航
    const loaded = new Promise((resolve) => loadWaiters.push(resolve));
    const nav = await send('Page.navigate', { url });
    if (nav && nav.errorText) throw new Error(`导航失败 ${url}: ${nav.errorText}`);
    await Promise.race([loaded, sleep(loadTimeout)]);
    try {
      await send('Page.bringToFront');
    } catch {
      /* ignore */
    }
  } catch (e) {
    await shutdown();
    throw e;
  }

  /** 视口 / 移动端模拟（可重复调用，用于竖屏→横屏） */
  async function applyViewport({ width, height, mobile = false, dpr = null }) {
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: dpr || (mobile ? 2 : 1),
      mobile: !!mobile,
      screenWidth: width,
      screenHeight: height,
      screenOrientation: mobile
        ? { type: height >= width ? 'portraitPrimary' : 'landscapePrimary', angle: height >= width ? 0 : 90 }
        : undefined,
    });
    await send('Emulation.setTouchEmulationEnabled', {
      enabled: !!mobile,
      maxTouchPoints: mobile ? 5 : 1,
    });
  }

  /** Runtime.evaluate，返回 by value；页面抛错 → reject */
  async function evaluate(expression, opt = {}) {
    const r = await send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: true,
        awaitPromise: opt.awaitPromise !== false,
        userGesture: opt.userGesture !== false,
        includeCommandLineAPI: false,
      },
      { timeout: opt.timeout || timeout },
    );
    if (r.exceptionDetails) {
      throw new Error(`eval 抛错：${describeException(r.exceptionDetails)}`);
    }
    return r.result ? r.result.value : undefined;
  }

  /** 不抛错的 evaluate：{ok, value} | {ok:false, error} */
  async function tryEval(expression, opt = {}) {
    try {
      return { ok: true, value: await evaluate(expression, opt) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  /** 轮询表达式直到真值 */
  async function waitFor(expression, opt = {}) {
    const deadline = Date.now() + (opt.timeout || 15000);
    const interval = opt.interval || 150;
    let last = null;
    while (Date.now() < deadline) {
      const r = await tryEval(expression);
      if (r.ok) {
        if (r.value) return r.value;
        last = r.value;
      } else {
        last = r.error;
      }
      if (opt.onPoll) opt.onPoll(r);
      await sleep(interval);
    }
    throw new Error(`waitFor 超时 ${opt.timeout || 15000}ms：${opt.label || expression}\n最后：${last}`);
  }

  /** 键盘：按一下（down→60ms→up） */
  async function key(code, clickCount = 1) {
    for (let i = 0; i < clickCount; i++) {
      await keyDown(code);
      await sleep(60);
      await keyUp(code);
      if (i + 1 < clickCount) await sleep(80);
    }
  }

  async function keyDown(code, modifiers = 0) {
    const info = keyInfo(code);
    await send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      code,
      key: info.key,
      windowsVirtualKeyCode: info.vk,
      nativeVirtualKeyCode: info.vk,
      modifiers: modifiers || info.mods || 0,
      text: info.key.length === 1 ? info.key : undefined,
      unmodifiedText: info.key.length === 1 ? info.key : undefined,
    });
  }

  async function keyUp(code, modifiers = 0) {
    const info = keyInfo(code);
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      code,
      key: info.key,
      windowsVirtualKeyCode: info.vk,
      nativeVirtualKeyCode: info.vk,
      modifiers: modifiers || info.mods || 0,
    });
  }

  /** 按住 ms 毫秒（游戏移动用这个，不是 key()） */
  async function hold(code, ms) {
    await keyDown(code);
    try {
      await sleep(ms);
    } finally {
      await keyUp(code);
    }
  }

  // ---- 鼠标 ----
  const mouse = {
    async move(x, y) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    },
    async down(x, y, button = 'left') {
      await send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button,
        buttons: button === 'left' ? 1 : button === 'right' ? 2 : 4,
        clickCount: 1,
      });
    },
    async up(x, y, button = 'left') {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button,
        buttons: 0,
        clickCount: 1,
      });
    },
    async click(x, y, opt = {}) {
      const button = opt.button || 'left';
      await mouse.move(x, y);
      await mouse.down(x, y, button);
      await sleep(opt.holdMs || 40);
      await mouse.up(x, y, button);
      if (opt.clickCount && opt.clickCount > 1) {
        await sleep(30);
        await mouse.click(x, y, { ...opt, clickCount: 1 });
      }
    },
    async wheel(deltaX, deltaY, x = 0, y = 0) {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x,
        y,
        deltaX,
        deltaY,
        button: 'none',
        buttons: 0,
      });
    },
  };

  // ---- 触摸（移动端摇杆）----
  const touchId = 1;
  const touch = {
    async start(x, y) {
      await send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y, id: touchId, radiusX: 2, radiusY: 2, force: 1 }],
      });
    },
    async move(x, y) {
      await send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y, id: touchId, radiusX: 2, radiusY: 2, force: 1 }],
      });
    },
    async end() {
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    /** 轻点（开始 → 60ms → 结束） */
    async tap(x, y) {
      await touch.start(x, y);
      await sleep(60);
      await touch.end();
    },
    /**
     * 拖动：从 (x1,y1) 连续 touchMove 到 (x2,y2)，总时长 durationMs。
     * 摇杆要的是「持续推住」的感觉，所以 steps 默认 24 ≈ 60Hz。
     */
    async drag(x1, y1, x2, y2, opt = {}) {
      const steps = opt.steps || 24;
      const durationMs = opt.durationMs || 600;
      const per = Math.round(durationMs / steps);
      await touch.start(x1, y1);
      try {
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          await touch.move(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
          if (opt.onStep) await opt.onStep(t, i);
          await sleep(per);
        }
        if (opt.afterHoldMs) await sleep(opt.afterHoldMs);
      } finally {
        await touch.end();
      }
    },
    /** drag 的别名，读起来更顺 */
    async swipe(x1, y1, x2, y2, opt = {}) {
      return touch.drag(x1, y1, x2, y2, opt);
    },
  };

  /** 截图 → 写文件 */
  async function screenshot(file, opt = {}) {
    const abs = path.resolve(file);
    await mkdir(path.dirname(abs), { recursive: true });
    const r = await send(
      'Page.captureScreenshot',
      {
        format: opt.format || 'png',
        quality: opt.format === 'jpeg' ? opt.quality || 90 : undefined,
        fromSurface: true,
        captureBeyondViewport: !!opt.fullPage,
      },
      { timeout: opt.timeout || timeout },
    );
    const buf = Buffer.from(r.data, 'base64');
    await writeFile(abs, buf);
    return { path: abs, bytes: buf.length };
  }

  /** 页面错误集：console error + exception + Log error */
  function consoleErrors(opt = {}) {
    const ignore = opt.ignore || ['favicon'];
    return errors.filter((e) => {
      const blob = `${e.text || ''} ${e.url || ''}`.toLowerCase();
      return !ignore.some((k) => blob.includes(String(k).toLowerCase()));
    });
  }

  async function resize(width, height, opt = {}) {
    await applyViewport({ width, height, mobile: opt.mobile === undefined ? mobile : opt.mobile });
  }

  /** 关 chrome、断 WS、清临时 profile（可重复调用） */
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    closed = true;
    for (const [, p] of pending) {
      clearTimeout(p.timer);
      p.reject(new Error(`CDP 关闭（${p.method} 未完成）`));
    }
    pending.clear();
    try {
      if (ws && ws.readyState === 1) ws.close();
    } catch {
      /* ignore */
    }
    ws = null;
    try {
      if (proc.exitCode === null && !proc.signalCode) {
        try {
          proc.kill('SIGTERM');
        } catch {
          /* ignore */
        }
        const exited = await waitExit(proc, 4000);
        if (!exited) {
          try {
            proc.kill('SIGKILL');
          } catch {
            /* ignore */
          }
          await waitExit(proc, 2000);
        }
      }
    } catch {
      /* ignore */
    }
    // 只清自己建的临时 profile（在 os.tmpdir 下且以 ae-cdp- 开头）
    try {
      if (profile.startsWith(os.tmpdir()) && path.basename(profile).startsWith('ae-cdp-')) {
        await rm(profile, { recursive: true, force: true, maxRetries: 2 });
      }
    } catch {
      /* 清不掉不影响结果 */
    }
  }

  const api = {
    port,
    pid: proc.pid,
    get closed() {
      return closed;
    },
    get logs() {
      return logs;
    },
    get errors() {
      return errors;
    },
    send,
    eval: evaluate,
    evaluate,
    tryEval,
    waitFor,
    screenshot,
    key,
    keyDown,
    keyUp,
    hold,
    mouse,
    touch,
    resize,
    consoleErrors,
    stderr: stderrTail,
    close: shutdown,
  };
  return api;
}

/** 直接运行：冒烟 —— node test/cdp.mjs [url] */
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const url = process.argv[2] || 'data:text/html,<h1 style="font:40px sans-serif">CDP OK</h1>';
  const cdp = await launch({ port: 9399, url, width: 800, height: 600 });
  try {
    console.log('title =', await cdp.eval('document.title || "(none)"'));
    console.log('eval 1+1 =', await cdp.eval('1+1'));
    const shot = await cdp.screenshot('shots/smoke-cdp.png');
    console.log('shot =', shot.path, shot.bytes, 'bytes');
    console.log('errors =', cdp.consoleErrors().length);
  } finally {
    await cdp.close();
    console.log('closed');
  }
}
