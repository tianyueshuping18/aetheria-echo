# QA 清单与缺陷记录

## 自动化结果（2026-12-21）

| 命令 | 结果 |
|---|---|
| `node test/all.mjs` | **42/42 通过** |
| `node test/browser.mjs` | **BROWSER OK**（桌面 9 项 + 移动段；console error 0） |
| `node test/coop.mjs` | **COOP OK**（双标签页 WebRTC 实连，双方 online，远端角色/Boss HP 同步） |
| `curl -I https://tianyueshuping18.github.io/aetheria-echo/` | **200** |

浏览器证据：`shots/qa-desktop.png`、`shots/qa-mobile.png`、`shots/12-coop.png`。

## 已修复（本轮实际踩到的坑）

| # | 症状 | 根因 | 修复 |
|---|---|---|---|
| 1 | 页面白屏，`window.AE` 不存在 | `combat.js` import 了 `util.js` 不存在的 `rand` | 增加 `export const rand = rnd` |
| 2 | 所有坐标/体力/能量变 `null` | main 调用 `combat.update(input, dt)` 参数反了，input 当 dt 做运算 → NaN | 改为 `update(sdt, input)` |
| 3 | 角色没有脸 | 脸部平面 z=0.119 被半径 0.125 的头球遮住 | 前移到 z=0.133 |
| 4 | 开局被强制对话卡住，移动测试 0m | `start()` 里 700ms 自动弹 intro | 移除自动对话，改为与 NPC 交互时触发 |
| 5 | 手机上摇杆拖 1.2s 只走 1.8m | 软件渲染帧率过低，rAF 在按住窗口内没跑够帧 | 增加子步进 + 测试按住 2s + 软件渲染 DPR 0.55 |
| 6 | 两个标签页一直 connecting | ① MQTT 子协议缺失（EMQX 400）② answer 的 SDP 被包成 `{sdp:{sdp}}` ③ host 反复重建 offer 导致 glare | 按 broker 配 `mqtt` 子协议；`_setRemote(msg.sdp)`；缓存单一 offer 只重发不重建 |
| 7 | 靠近锚点就刷 Boss | `checkBoss` 半径 17m，锚点距 Boss 12m | 改为 9.5m；碑座按 F 可手动唤醒 |
| 8 | 高画质草仍然稀疏 | 草地 InstancedMesh 按初始 low 分配 4200，setQuality 无法超过 | 固定分配 18000，按画质设 `count` |
| 9 | 手机技能键重叠 | E/Q/闪避底部偏移过近 | 重排弧形：E 96px、Q 10px、闪避 52px、跳 140px |
| 10 | 竖屏图标显示豆腐块 | `⟳` 字体缺失 | 改为 CSS 画的手机轮廓 + 旋转动画 |
| 11 | 伤害数字出现 `298.6363636` | 超载/扩散走 `rawDamage` 未取整 | `rawDamage` 入口 `Math.round` |
| 12 | Boss 两只巨大白眼睛很滑稽 | 通用眼睛按 boss scale 2.5 放大 | Boss 不生成通用眼睛，改用面甲 + 核心 |
| 13 | 宝箱按 F 没反应 | 宝箱只做了 InstancedMesh，没注册 interactable；且 `clearEdges` 在交互前清掉了 F 边沿 | 注册 24 个宝箱交互点；把清边沿移到交互/任务更新之后 |

## 已知问题

### P0（不影响上线）
- 无。桌面/移动主要路径均可玩，线上 200，存档刷新不丢。

### 新增验收（v1.1.0）
- 角色创建：男女两套旅者建模、名字进入存档、NPC 用名字称呼（CDP 实测「陶禾抬头看见你：『林渡，你来了。』」）。
- 新手教程：桌面/手机自动识别，12 步；移动步实测自动进入「视角」；可跳过。
- Boss：韧性条 + 破韧失衡 3s（伤害 +35%）、章节开场台词、阶段台词；CDP 实测 `staggerT≈2.33`、UI 韧性条与台词触发。
- 磐岩守望者岩落：5 个红圈 + 1 个绿圈安全区，绿圈内免伤；Node 测试与 CDP 截图均验证。
- 石柱：Boss 场地 5 根石柱，玩家会被推出、双方投射物会被石柱挡住；Node 测试验证。
- 设置：继续游戏 / 重置进度 / 新手教学 / 重新创建角色。
- 本地账号：创建→改名/改资源→刷新→登录→存档恢复（CDP 实测 8888 原石与名字恢复）。
- Google 登录：代码完成（GIS + Drive appDataFolder），无 Client ID，未做实连验证。
- Service Worker：线上实测注册/`ae-v1.2.0` 缓存/断网重载 `window.AE` 仍可用。

### P1（建议下一轮）
1. **真机帧率未实测**：本机无 GPU，只有 SwiftShader；draw call 101–110、三角 46k–75k 达标，但“中端手机 ≥40fps”需在真机复核。
2. **Boss 战深度不足**：只有砸地/冲锋/扇形弹幕/二阶段火雨四种动作，缺少阶段台词与部位破坏。
3. **角色美术是程序化低模**：五官可辨、剪影成立，但离商业卡通渲染还有距离；头发/衣褶是几何体拼接。
4. **联机只同步 Boss 与玩家位置**，普通怪各自模拟；跨 NAT 无 TURN，严格对称 NAT 下可能连不上。
5. **c3 墟海**部分任务点在水面/浅水，视觉上像站在水里；岛屿抬升已做，但岸边过渡还可再修。

### P2（打磨）
- 2D 视图只有色块与小点，缺少地形纹理与技能特效。
- 对话没有语音/表情切换；NPC 只有待机浮动。
- 祈愿没有十连动画，只是结果卡片。
- 水面只有菲涅尔 + 高光，没有岸边泡沫。
- 本地排行榜只记录最快 Boss / 最高伤害，没有多周目榜单。

## 复现命令

```bash
cd ~/work/projects/aetheria-echo
python3 -m http.server 8787 --bind 127.0.0.1 &
node test/all.mjs
node test/browser.mjs
node test/coop.mjs
```

## 截图清单

| 文件 | 内容 |
|---|---|
| `shots/01-title.png` | 标题页（3D 世界模糊背景 + 金色衬线） |
| `shots/02-explore.png` | 风起之野探索 |
| `shots/03-combat.png` | 多敌战斗 / 伤害数字 / 反应 |
| `shots/04-boss.png` | 风蚀巨像与 Boss 血条 |
| `shots/05-gacha.png` | 祈愿十连结果与保底信息 |
| `shots/06-character.png` | 角色面板（等级/天赋/命座/武器） |
| `shots/07-closeup.png` | 角色特写（五官与剪影） |
| `shots/08-map.png` | 世界地图与锚点 |
| `shots/09-party.png` | 队伍/角色切换 |
| `shots/10-mobile-landscape.png` | 手机横屏 + 摇杆按住 + 技能扇区 |
| `shots/11-mobile-portrait.png` | 竖屏拦截 |
| `shots/12-coop.png` | 双人联机 |
| `shots/13-2d-view.png` | 2D 战术视图 |
| `shots/14-menu-leaderboard.png` | 菜单 / 本地排行榜 / 存档 |
| `shots/15-online.png` | 线上实机截图 |
| `shots/16-create-female.png` | 角色创建 · 女旅者 |
| `shots/17-create-male.png` | 角色创建 · 男旅者 |
| `shots/18-tutorial.png` | 桌面新手教程 |
| `shots/19-tutorial-mobile.png` | 手机新手教程 |
| `shots/20-settings-account.png` | 设置 / 账号 / 云存档 |
| `shots/21-online-create.png` | 线上角色创建 |
| `shots/22-online-tutorial.png` | 线上新手教程 |
| `shots/23-traveler-closeup.png` | 旅者特写 |
| `shots/24-boss-stagger.png` | Boss 失衡 / 韧性条 |
| `shots/25-rockfall.png` | 磐岩守望者岩落 / 绿圈安全区 |
