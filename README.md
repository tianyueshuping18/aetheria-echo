# Aetheria Echo · 余响之环

一个可以直接在浏览器里玩的 **3D 动作 RPG**。原生 ES module + Three.js，零构建，打开网页就能跑。

**在线玩：** https://tianyueshuping18.github.io/aetheria-echo/

![标题页](shots/01-title.png)

## 这是什么

大地被「碑」钉住地脉，元素是物质退场时留下的「余响」。能听见余响、并让它们排队的人，叫**回响者**。

你从回响原野出发，穿过风起之野、苍岩台地、墟海与熔风谷，点亮方碑、打开宝箱、把四颗钉子一颗颗拔出来。每一章有独立地貌、天气、三位 NPC、四幕任务与一位章节 Boss。

- **旅者 + 6 位可玩角色**：旅者（风/单手剑，开局可选男女两套建模并命名）、烬（火）、澜（水）、隼（雷）、砚（岩）、霁（冰）、游（风）
- **10 种元素反应**：蒸发、融化、超载、超导、感电、绽放、激化、燃烧、扩散、结晶
- **战斗**：三段普攻、蓄力重击、0.35s 无敌闪避、元素战技、元素爆发、护盾、体力、Boss 两阶段
- **内容**：4 章 × 4 幕 = 16 条任务链、12 位 NPC、26 种敌人、4 位 Boss、12 个宝箱、12 座方碑、5 个传送锚点
- **养成**：Lv.1–90、6 档突破、天赋 1–10、命座 C1–C6（数值生效）、武器与精炼
- **祈愿**：0.6% 五星 / 74 抽软保底（每抽 +6.2%）/ 90 抽硬保底 / 四星 10 抽保底 / 限定 50-50
- **新手教程**：自动识别手机/桌面，逐步教移动、视角、普攻、重击、E/Q、闪避、跳跃、切人、地图
- **角色创建**：男女两套旅者建模 + 自定义名字，NPC 会用名字称呼你
- **存档**：localStorage 自动保存 + 本地多账号（PIN）+ Google 登录 / Drive 云存档 + 导出/导入 JSON + 版本迁移
- **离线缓存**：Service Worker 缓存应用外壳，首次加载后断网也能进
- **联机**：2 人房间码 co-op（WebRTC DataChannel + 手写 MQTT 公共信令），可以一起打同一只 Boss；信令失败会优雅回到单机
- **本地排行榜**：最快 Boss、最高单次伤害、累计击杀/伤害/祈愿
- **2D 战术视图**：按 V 随时切换，低端设备也能玩

| 探索 | 战斗 |
|---|---|
| ![探索](shots/02-explore.png) | ![战斗](shots/03-combat.png) |

| Boss | 角色 |
|---|---|
| ![Boss](shots/04-boss.png) | ![角色](shots/07-closeup.png) |

| 旅者特写 | 设置 / 账号 |
|---|---|
| ![旅者](shots/23-traveler-closeup.png) | ![设置](shots/20-settings-account.png) |

| 祈愿 | 地图 |
|---|---|
| ![祈愿](shots/05-gacha.png) | ![地图](shots/08-map.png) |

| 角色创建 | 新手教程 |
|---|---|
| ![创建](shots/16-create-female.png) | ![教程](shots/18-tutorial.png) |

| 手机横屏 | 竖屏拦截 |
|---|---|
| ![手机横屏](shots/10-mobile-landscape.png) | ![竖屏拦截](shots/11-mobile-portrait.png) |

更多截图在 [`shots/`](shots/)，角色创建/教程/设置/旅者特写见 `shots/16..23`。

## 怎么玩

### 第一次进入

点「开始旅程」→ 输入名字、选男/女 → 自动进入新手教程。教程会按设备显示键位；可随时「跳过教程」。之后在「设置」里可以继续游戏、重置进度、重新创建角色或重开教程。

### 桌面（LoL 式键位 + 原神式第三人称）

- **W A S D** 移动，**鼠标**转视角（点击画面锁定指针，Esc 释放），**滚轮**缩放
- **左键**三段普攻；**按住左键 350ms / 右键**蓄力重击；**E** 战技；**Q** 爆发
- **1–4** 切人；**Shift 按住**疾跑、**点按**闪避（0.35s 无敌）；**空格**跳跃，空中再按展开风之翼
- **F** 交互；**中键**锁定；**M/B/C/G** 地图/背包/角色/祈愿；**V** 切 2D；**Esc** 菜单

### 手机（强制横屏）

- **左半屏任意位置按下**出现浮动摇杆，拖出 1.35 倍半径进入疾跑；双击摇杆冲刺
- **右半屏拖动**转视角；**双指**缩放
- 右下 **普攻大键**、**E/Q/闪避**弧形排布；**长按普攻**重击；**拖动技能**瞄准，松手施放；拖到左下取消区取消
- **跳**、**F 交互**在扇区上方；竖屏时出现全屏「请横屏游玩」遮罩

完整键位与手感参数见 [`docs/controls.md`](docs/controls.md)，账号/云存档见 [`docs/account.md`](docs/account.md)。

## 本地运行

```bash
cd aetheria-echo
python3 -m http.server 8787 --bind 127.0.0.1
# 打开 http://127.0.0.1:8787/
```

不需要 npm install，不需要打包。`vendor/three.module.min.js` 已内置（Three.js r160，MIT）。

## 测试

```bash
node test/all.mjs        # 41 项纯逻辑回归：数据/反应/祈愿分布/养成/任务/存档/档案/高度场
node test/browser.mjs    # CDP 真浏览器：进入→移动→刷怪→攻击→面板→3D/2D→截图；桌面 + 手机
node test/coop.mjs       # 双标签页 WebRTC co-op 实连
```

测试使用本机 Playwright Chromium（`~/.cache/ms-playwright/...`），不装 npm 包。若 8787 未启动，`test/browser.mjs` 会自己起一个静态服务。

## 部署

仓库 `main` 根目录直接发布 GitHub Pages，`.nojekyll` 已加。改完 push 即可：

```bash
git add -A && git commit -m "..." && git push origin main
```

## 目录

```
index.html / styles.css       外壳、HUD、移动端
js/data.js                    数值 / 角色 / 敌人 / 章节 / 反应 / 祈愿
js/content.js                 剧情、NPC、16 条任务、刷怪表（纯数据）
js/state.js                   存档、养成、任务累计计数、迁移
js/gacha.js                   祈愿概率与保底
js/combat.js                  战斗数学、反应、AI、Boss 两阶段
js/terrain.js                 解析高度场（纯函数）
js/world.js                   地形 / 天空 / 水 / 草 / 树 / 点位 / 天气
js/three-view.js              toon + 描边 + 边缘光、角色 rig、VFX、相机
js/two-view.js                2D 战术视图
js/ui.js                      HUD / 面板 / 对话 / 移动端控制
js/net.js                     WebRTC + 最小 MQTT 信令
js/account.js                 本地多账号 + Google OAuth + Drive 云存档
sw.js                         离线缓存 Service Worker
js/audio.js                   程序化 WebAudio
js/main.js                    主循环、输入、交互、联机同步
test/ docs/ shots/ vendor/
```

## 性能

在无 GPU 的 headless SwiftShader 下实测（1280×720）：

| 项 | 实测 | 预算 |
|---|---|---|
| draw call | 101–110 | ≤220 |
| 三角面 | 46k–75k | ≤350k |
| DPR | ≤1.5（手机 1.25，软件渲染 0.55） | ≤1.5 |
| 纹理 | 27 张，全部代码生成 | ≤8MB |

自动降档：连续低于 32fps 时按 高→中→低 降级（关阴影→降 DPR→减草→缩短雾距）。真实 GPU 的 60fps / 中端手机 40fps 需要在目标设备复核；当前机器没有 GPU，未伪造真机帧率。

## 隐私

- 存档只写当前浏览器的 `localStorage`，不经过任何游戏服务器。
- 联机使用公共 MQTT 信令交换 WebRTC 连接信息；房间码即房间标识，对局数据走 P2P DataChannel。
- 导出的存档 JSON 不含账号、设备或位置信息。
- 仓库不包含任何 token、真实姓名或私人邮箱。
- Google 登录的 access token 只存在 `sessionStorage`；云存档写入用户自己的 Drive `appDataFolder`。
- Service Worker 只缓存同源静态资源，不缓存 Google API。

## 素材与许可

- 运行时唯一第三方库：**Three.js r160**，MIT，见 [`vendor/THREE-LICENSE`](vendor/THREE-LICENSE)。
- 角色、地形、天空、水面、UI、音效、音乐全部由代码/Canvas/WebAudio 程序化生成，无外部美术或音频素材。
- 世界观、角色名、章节名均为原创；不使用《原神》专名或官方素材。
