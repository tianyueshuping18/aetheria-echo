# RESUME — Aetheria Echo

> 任何时候新会话先读本文件；六节固定，不增不减。

## 1. 当前版本
`0.8.0`（唯一来源 `js/data.js` 的 `APP_VERSION`）
线上：https://tianyueshuping18.github.io/aetheria-echo/
本地：`python3 -m http.server 8787 --bind 127.0.0.1`（托管 job）

## 2. 已完成
- 零构建站点；Three.js r160 已 vendor 到 `vendor/three.module.min.js`；Pages 从 main 根发布；`.nojekyll`。
- 3D 世界：解析高度场、四章地貌、天空/太阳/云、湖面 shader、草 InstancedMesh、树/岩、天气粒子、方碑/宝箱/锚点/NPC/Boss 碑座。
- 角色 rig：6 角色（烬/澜/隼/砚/霁/游），toon ramp + 屏幕空间描边 + fresnel 边缘光；程序化 11+ 动作（idle/run/sprint/jump/fall/glide/attack1-3/heavy/skill/burst/hurt/dead/land）。
- 战斗：三段普攻、重击、闪避 0.35s 无敌、E/Q、体力、护盾、10 种反应（蒸发/融化/超载/超导/感电/绽放/激化/燃烧/扩散/结晶）、Boss 两阶段。
- 内容：4 章 × 4 幕 = 16 任务（每幕 4–6 步，五种 step，累计计数）、12 NPC、对话、24 敌人配置、4 Boss、12 宝箱、12 方碑、5 锚点。
- 养成：等级 1–90 / 突破 6 档 / 天赋 1–10 / 命座 C1–C6 数值生效 / 武器与精炼。
- 祈愿：0.6% / 74 软保底 +6.2% / 90 硬保底 / 四星 10 抽 / 限定 50-50。
- 存档：localStorage + 导出/导入 JSON + v0/坏档/未来版本迁移。
- UI：标题页、HUD、角色/背包/地图/祈愿/菜单/联机面板、对话、伤害数字、移动端摇杆与技能扇区、竖屏遮罩、2D 战术视图。
- 联机：WebRTC DataChannel + 手写最小 MQTT 3.1.1 公共信令（HiveMQ/EMQX/Mosquitto），房间码、远端角色/Boss 同步、8s 失败优雅降级。
- 回归：`node test/all.mjs` 34/34；`node test/browser.mjs`（CDP 桌面+移动）全绿；console error 0。

## 3. 未完成（按优先级）
1. P0：联机双标签页实连验证（host/join 全流程、Boss 共享 HP）。
2. P0：正式 8+ 张 `shots/` 视觉自检（当前已有 10 张，需重拍角色特写/探索/Boss）。
3. P1：Boss 战可玩性调优（TTK、红圈提示、二阶段技能）。
4. P1：任务链全四章自动通关验证（Node campaign 测试）。
5. P1：性能实测（draw call/tri/DPR/fps）写入 docs。
6. P2：README/docs/复盘报告补全。
7. P2：移动端技能拖动瞄准与取消区实测。
8. P2：水面试色/熔风谷地貌视觉。

## 4. 下一步三条
1. 重拍 `shots/01..11`，确认标题/探索/战斗/Boss/角色特写/手机横竖屏都可见。
2. 写 `test/campaign.mjs` 与 `test/coop.mjs`，跑四章通关 + 两标签页联机。
3. 补 README/docs/PROGRESS/复盘报告，跑全量回归并 push。

## 5. 已知坑
- `combat.update(dt, input)` 参数顺序：main 里必须 `update(sdt, input)`；反过来会把 input 当 dt，所有数值变 NaN（已修一次）。
- `util.js` 导出 `rnd`，`rand` 只是别名；新代码别 import 不存在的名字。
- 所有 NPC 位置来自 content 的 talk marker；改 content 坐标会移动 NPC。
- c3 墟海是湖，中央岛/碑岛/Boss 岛由 `terrain.js` 的 island 抬升；改高度场会淹任务点。
- 软件渲染（SwiftShader）会被自动降为 low，截图想看清草/阴影要显式 `AE.setQuality('high')`。
- 移动端摇杆视觉层必须 `pointer-events:none`（已做），否则触摸被拦截。
- 联机信令先试 HiveMQ；公共 broker 可能限流，失败 8s 内必须降级，不许白屏。
- 存档写盘用 try/catch；Node 测试无 localStorage，只能走内存。

## 6. 验证命令
```bash
cd ~/work/projects/aetheria-echo
node test/all.mjs
node test/browser.mjs
node tools/shot.mjs http://127.0.0.1:8787/ shots/check.png 1440 900 "AE.debug.start()"
curl -s -o /dev/null -w '%{http_code}\n' https://tianyueshuping18.github.io/aetheria-echo/
```
