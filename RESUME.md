# RESUME — Aetheria Echo

> 任何时候新会话先读本文件；六节固定。最后更新：v1.3.1 / 2026-12-21 03:35。

## 1. 当前版本
`1.3.1`（唯一来源 `js/data.js` 的 `APP_VERSION`）
线上：https://tianyueshuping18.github.io/aetheria-echo/
本地：`node tools/serve.mjs 8787` 或 `python3 -m http.server 8787 --bind 127.0.0.1`

## 2. 已完成
- 7 角色：旅者（男女两套建模、自定义名字、风/单手剑）+ 烬/澜/隼/砚/霁/游；toon 4 阶 ramp + 描边 + 边缘光；11+ 动作；椭圆脸部 canvas、放大五官、手套/靴口/胸徽。
- 角色创建：标题「开始旅程」→ 名字 + 性别 + 3D 预览 → 进入教程；「设置 → 重新创建角色」可改；NPC 用名字称呼。
- 新手教程：12 步，自动识别桌面/手机；键位/按钮高亮；移动/视角/普攻/重击/E/Q/闪避/跳跃/切人/F/M；训练木桩、无敌、可跳过；`state.tutorial.done` 持久化。
- 设置页：继续游戏、新手教学模式、重新创建角色、重置进度；画质/视图/音量/灵敏度/FPS；导出/导入/复制/重置存档；本地排行榜；联机入口。
- 账号：本地多账号（PIN SHA-256）创建/登录/自动保存；Google OAuth（GIS）+ Drive `appDataFolder` 下载/上传/双向同步；token 只在 sessionStorage；无 Client ID 时给明确提示。
- 缓存：`sw.js` 缓存应用外壳，网络优先、断网回退；线上实测 `ae-v1.3.1` 缓存 + 离线重载成功。
- 原有：4 章 16 幕 72 步任务、12 NPC、26+ 敌人、4 Boss、10 反应、祈愿保底、存档迁移、本地排行榜、2D/3D、WebRTC 房间码 co-op。
- 回归：`node test/all.mjs` **40/40**；`node test/browser.mjs` **BROWSER OK**（桌面+手机，console error 0）；`node test/coop.mjs` **COOP OK**。
- 文档：README、docs/controls|systems|story|qa|account、PROGRESS、复盘报告、24 张截图。

## 3. 未完成（按优先级）
1. P1：真机（Android 中端）帧率实测；本机无 GPU。
2. P1：Google 登录无 Client ID，未做实连；代码路径 + 配置文档已就绪。
3. P1：Boss 部位破坏/安全区机制（韧性、失衡与台词已完成）。
4. P2：角色美术继续升级（头发片/衣摆/手指/表情）。
5. P2：联机 TURN + 普通怪 host 权威。
6. P2：后六章（主动砍到 4 章）。

## 4. 下一步三条
1. 用真实 Google OAuth Client ID 走一遍登录/上传/换设备恢复，把结果写进 docs/qa.md。
2. 真机跑 30 分钟，按帧率调草/阴影/DPR。
3. 用两台真机复测房间码 co-op，并补 TURN。

## 5. 已知坑
- `combat.update(dt, input)` 参数顺序：main 必须 `update(sdt, input)`；写反所有数值 NaN。
- 角色创建/教程依赖 `state.player.created`、`state.tutorial.done`；迁移时“有击杀/已完成任务”的旧档会视为已创建、已过教程。
- 教程自动推进依赖 `tutorialTick`，低帧率下需要真实帧；测试可手动 `AE.game.tutorialNext()`。
- 旅者性别改了要 `view.rebuildChar('traveler')`；名字只改 `CHAR_BY_ID.traveler.name` 不用重建。
- NPC 位置由 content 的 talk marker 决定，main 每帧 `world.syncQuestNPC()` 移动目标 NPC，别删。
- 摇杆视觉层必须 `pointer-events:none`；`clearEdges` 必须在交互/任务更新之后。
- 联机：broker 子协议按配置；answer 直接 `setRemote(msg.sdp)`；host 缓存单个 offer，避免 glare。
- Google 登录必须由应用所有者配置 OAuth Client ID（Web 应用 + 授权 JS 来源 + 启用 Drive API）；没有 Client ID 时只提示，不伪造登录。
- SW 只在 https 注册；本地 http 不注册，避免测试缓存旧代码。改版本时同步 `sw.js` 的 `V`。
- 软件渲染自动 low + DPR 0.55；截图想看清草/阴影要 `AE.game.setQuality('high')`。

## 6. 验证命令
```bash
cd ~/work/projects/aetheria-echo
node test/all.mjs
node test/browser.mjs
node test/coop.mjs
node tools/shot.mjs http://127.0.0.1:8787/ shots/check.png 1440 900 "AE.debug.start()"
curl -s -o /dev/null -w '%{http_code}\n' https://tianyueshuping18.github.io/aetheria-echo/
```
