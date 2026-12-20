# RESUME — Aetheria Echo

> 任何时候新会话先读本文件；六节固定。最后更新：v1.0.2 / 2026-12-21 01:00。

## 1. 当前版本
`1.0.2`（唯一来源 `js/data.js` 的 `APP_VERSION`）
线上：https://tianyueshuping18.github.io/aetheria-echo/
本地：`node tools/serve.mjs 8787` 或 `python3 -m http.server 8787 --bind 127.0.0.1`

## 2. 已完成
- 零构建站点；Three.js r160 vendor 到本地；Pages main 根发布；`.nojekyll`。
- 3D 世界：四章解析高度场、天空/太阳/云、湖面 shader、18k 草 InstancedMesh、树/岩、天气、方碑/宝箱/锚点/NPC/Boss 碑座。
- 角色 rig：6 角色，toon 4 阶 ramp + 屏幕空间描边 + fresnel 边缘光；程序化 11+ 动作；脸部 canvas 五官；裙摆/肩甲/披风/马尾。
- 战斗：三段普攻/重击/闪避无敌/E/Q/体力/护盾/10 反应/Boss 两阶段；伤害数字、顿帧、屏震、粒子池。
- 内容：4 章 × 4 幕 = 16 任务（72 步，五种 step，累计计数）、12 NPC、26 敌人、4 Boss、12 宝箱、12 方碑、5 锚点、对话链。
- 养成：Lv1–90 / 6 突破 / 天赋 1–10 / 命座 C1–C6 / 武器精炼；本地排行榜（最快 Boss、最高伤害、累计统计）。
- 祈愿：0.6% / 74 软保底 +6.2% / 90 硬保底 / 四星 10 抽 / 限定 50-50；100k 模拟回归。
- 存档：localStorage + 导出/导入 JSON + v0/坏档/未来版本迁移；刷新不丢；已 CDP 实测 7777→reload→7777。
- UI：标题页/HUD/角色/背包/地图/祈愿/菜单/联机面板/对话/移动端摇杆/技能扇区/竖屏遮罩/2D 战术视图。
- 联机：WebRTC DataChannel + 手写最小 MQTT 3.1.1（EMQX/HiveMQ 多 broker + 子协议），房间码、远端角色、Boss HP 同步；`test/coop.mjs` 双标签页实连 OK；失败隐藏入口。
- 回归：`node test/all.mjs` 36/36；`node test/browser.mjs` BROWSER OK（桌面+移动，console error 0）；`node test/coop.mjs` COOP OK。
- 性能：draw call 101–110、三角 46k–75k、纹理 27、DPR≤1.5；自动降档；软件渲染 DPR 0.55。
- 文档：README、docs/controls|systems|story|qa、PROGRESS、复盘报告、14 张截图。

## 3. 未完成（按优先级）
1. P1：真机（Android 中端）帧率实测；本机无 GPU，只有 SwiftShader。
2. P1：Boss 机制深度（阶段台词、部位破坏、安全区机制）。
3. P1：角色美术继续升级（头发片/衣摆/手指/表情）。
4. P1：联机补 TURN、普通怪 host 权威。
5. P2：2D 视图纹理与技能特效；祈愿十连动画；水面岸边泡沫。
6. P2：后六章（设定线有 10 章，按“4 章好玩 > 10 章卡顿”主动砍到 4 章）。

## 4. 下一步三条
1. 真机跑 30 分钟，按实测帧率调草量/阴影/DPR，把结果写回 docs/qa.md。
2. 给 Boss 加“红圈安全区 + 柱子遮挡 + 二阶段台词”，并补 TTK 实测。
3. 联机加 TURN 配置与普通怪同步；用两台真实设备复测房间码。

## 5. 已知坑
- `combat.update(dt, input)` 参数顺序：main 必须 `update(sdt, input)`；写反会把 input 当 dt，所有数值 NaN。
- `util.js` 导出 `rnd`，`rand` 是别名。
- NPC 位置由 content 的 talk marker 决定；main 每帧调用 `world.syncQuestNPC()` 把目标 NPC 移到当前步骤 marker，别删。
- c3 墟海中央岛/碑岛/Boss 岛由 `terrain.js` island 抬升；改高度场会淹任务点。
- 软件渲染自动 low + DPR 0.55；截图想看清草/阴影要 `AE.game.setQuality('high')`。
- 摇杆视觉层必须 `pointer-events:none`。
- 联机：broker 子协议要按配置；answer 直接 `setRemote(msg.sdp)`，不要包 `{sdp:...}`；host 缓存单个 offer，不要每次 hello 重建（glare）。
- 公共 broker 可能限流；失败 12s 内降级，不许白屏。
- 存档写盘 try/catch；Node 测试无 localStorage，只走内存。

## 6. 验证命令
```bash
cd ~/work/projects/aetheria-echo
node test/all.mjs
node test/browser.mjs
node test/coop.mjs
node tools/shot.mjs http://127.0.0.1:8787/ shots/check.png 1440 900 "AE.debug.start()"
curl -s -o /dev/null -w '%{http_code}\n' https://tianyueshuping18.github.io/aetheria-echo/
```
