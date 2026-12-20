# AETHERIA ECHO — 模块契约 v1

零构建静态站。原生 ES module + importmap。运行时唯一第三方库：`vendor/three.module.min.js`（r160，本地）。
所有 UI 用 DOM/CSS；3D 用 Three.js。中文优先。UTF-8。

本地：`python3 -m http.server 8787 --bind 127.0.0.1` → `http://127.0.0.1:8787/`
线上：`https://tianyueshuping18.github.io/aetheria-echo/`

## 0. 文件所有权

| 文件 | 所有者 | 说明 |
|---|---|---|
| `index.html` `styles.css` `js/main.js` `js/ui.js` | lead | 外壳、HUD、面板、输入、循环 |
| `js/data.js` `js/state.js` `js/gacha.js` `js/combat.js` | lead | 数值、存档、祈愿、战斗数学 |
| `js/terrain.js` `js/world.js` `js/three-view.js` | lead | 高度场、场景、渲染、角色 rig |
| `js/net.js` | lead | WebRTC co-op |
| `js/content.js` | content-agent | 章节/任务/对话/刷怪表（纯数据） |
| `js/audio.js` | audio-agent | 程序化音频（纯 WebAudio） |
| `test/*.mjs` `tools/*.mjs` | qa-agent | 回归与 CDP 工具 |

**禁止**：跨文件写入、`git commit`、改 `CONTRACT.md`、引入 npm 包、远程资源（字体/CDN 纹理）。

## 1. 单位与坐标

- 1 单位 = 1 米，Y 向上，右手系。地面 `heightAt(x,z)` 解析函数，玩家/敌人/相机/植被共用。
- 世界 `[-240,240]²`；四章区域：风起之野 `(-110,-90)`、苍岩台地 `(90,-80)`、墟海 `(-80,100)`、熔风谷 `(110,100)`。区域半径 ~85m。
- 水面 `y=0.35`（墟海区域下陷成湖）。出生点 `(0, 4)`。
- 角色身高 1.64–1.70m；玩家胶囊半径 0.38；敌人半径 `def.radius`（0.5–2.4）。
- 朝向：`rotation.y=0` 面向 +Z。移动向量 `(x,z)`；相机 yaw 0 看向 -Z（从角色背后）。

## 2. 全局总线 `js/bus.js`（lead 写）

```js
bus.on(name, fn) / off / once / emit(name, payload)
```
事件表：
| 事件 | payload | 触发 |
|---|---|---|
| `hit` | `{target, dmg, crit, elem, reaction, x,y,z, kind}` | 每次伤害结算后（渲染数字/音效） |
| `enemy:die` | `{id, defId, chapter, x,z, elite, boss}` | 敌人死亡 |
| `quest:event` | `{type:'goto'|'talk'|'kill'|'collect'|'use', target, chapter, n:1}` | 任务累计计数 |
| `char:switch` | `{from,to}` | 切人 |
| `skill` / `burst` | `{charId, elem}` | 施放 |
| `loot` | `{kind:'chest'|'drop', id, rewards}` | 宝箱/掉落 |
| `ui:toast` | `{text, kind}` | 提示 |
| `ui:dialog` | `{lines, onDone}` | 对话 |
| `ui:panel` | `{name}` | 开面板 |
| `world:interact` | `{kind, id}` | F 交互 |
| `view:change` | `{'3d'|'2d'}` | 视图切换 |
| `net:status` | `{status:'off'|'connecting'|'online'|'error', room, peers}` | 联机 |
| `net:remote` | `{x,y,z,rot,charId,anim}` | 远端玩家 |
| `save` | `{}` | 存档已写 |

## 3. 存档 schema（`localStorage['aetheria-echo.save']`，JSON）

```js
{
  v: 1, app: '0.8.0', created: 0, updated: 0,
  player: { name:'旅者', level:1, exp:0, ascension:0, mora:12000, primogems:3200, adventureExp:0 },
  chars: { jin:{owned:true,level:1,exp:0,ascension:0,talent:{normal:1,skill:1,burst:1},constellation:0,weapon:'w_ember'}, ... },
  party: ['jin','ji','you','yan'], active: 0,
  weapons: { w_ember:{count:1,refine:1}, ... },
  inventory: { crystal:0, shard:0, sigil:0, book:0, ore:0 },
  pity: { limited:0, standard:0, four:0, guaranteed:false, total:0 },
  stats: { wishes:0, kills:0, bosses:0, chests:0, playtime:0, deaths:0 },
  world: { chests:[], monuments:[], waypoints:['wp_center'], bosses:[] },
  quests: { counters:{}, completed:[], active:null, chapter:1, seen:[] },
  settings: { quality:'auto', view:'3d', volume:0.7, music:0.5, sensitivity:1, showFps:false, mobileScale:1 },
  coop: { name:'' }
}
```
迁移：`migrateSave(raw)` 必须接受 `v:0/无版本/缺字段/未来版本`，补默认值，绝不 throw。导出 `exportSave()` → JSON 字符串；`importSave(text)` → `{ok, error}`。

## 4. 模块 API

### `js/data.js`
```js
APP_VERSION, ELEMENTS, CHARS (6), CHAR_BY_ID, WEAPONS, ENEMIES (24), ENEMY_BY_ID,
CHAPTERS (4×4 acts), REACTIONS, ASCENSION, TALENTS, CONSTELLATIONS, GACHA, QUESTS? (来自 content.js)
```
- `CHARS[i]`: `{id,name,title,rarity,elem,weapon,baseHP,baseATK,baseDEF,color,accent,skill:{name,cd,mult,radius,type,gain,desc},burst:{name,cost,mult,radius,type,desc}}`
- `ENEMIES[i]`: `{id,name,elem,hp,atk,def,speed,radius,ai:'melee'|'ranged'|'charger'|'flyer',color,scale,elite,boss,chapter,tags[]}`
- `CHAPTERS[i]`: `{id,name,theme,center:{x,z},weather,color,sky,boss,npcs:[3],acts:[4],quests:[4],monuments:[3],chests:[6],waypoint:{x,z}}`
- 任务来自 `content.js` 的 `QUESTS`，data.js 汇总导出。

### `js/state.js`
```js
state, load(), save(force), resetSave(), exportSave(), importSave(text), migrateSave(raw)
charStats(id) -> {hp, atk, def, critRate, critDmg, elemBonus, cdReduction, energyRegen, constellation}
addExp(n), levelUp(), ascend(id), upgradeTalent(id,key), equipWeapon(id,wid), pullChars...
questEvent(type,target,chapter), acceptQuest(id), completeStep(...)
addItem(kind,n), spendMora(n), addPrimogems(n)
```
纯逻辑，不 import three / DOM。写盘用 try/catch（Node 无 localStorage 时静默）。

### `js/terrain.js`
```js
heightAt(x,z), normalAt(x,z,out), slopeAt(x,z), waterLevel, regionAt(x,z), REGIONS
noise2, fbm2, makeRng(seed)
```
纯函数，不 import three。

### `js/world.js`
```js
class World { constructor(scene, quality); build(); update(dt,camera); heightAt; dispose();
  interactables:[{id,kind,x,z,r,label,active}]; spawnPoints; chests; monuments; waypoints;
  nearestInteractable(x,z); setChapter(id); setWeather(type) }
```
只 import three + terrain + data + state。

### `js/three-view.js`
```js
class ThreeView {
  constructor(canvas, opts)
  scene, camera, renderer
  buildWorld(world), setQuality(q), resize()
  addPlayer(def), setActiveChar(def), playAnim(name, dur)
  spawnEnemy(inst), removeEnemy(id), syncEnemies(list)
  spawnRemotePlayer(def), updateRemote(payload)
  vfx(kind, x,y,z, color, opts), damageNumber(x,y,z,text,crit,elem)
  cameraRig: {yaw,pitch,dist,target,shake}
  update(dt, snapshot)   // snapshot: {player:{x,y,z,rot,speed,grounded,gliding,state}, enemies, cameraInput}
  render()
  toScreen(x,y,z) -> {x,y,visible}
  dispose()
}
```
`playAnim` 名称：`idle run sprint jump fall glide attack1 attack2 attack3 heavy skill burst hurt dead land`（11+）。
材质：MeshToonMaterial + 4 阶 gradientMap(NearestFilter) + rim light onBeforeCompile + inverted hull outline（屏幕空间等宽）。
光照：sun 1.05 / ambient 0.5 / hemi 0.55 / fill 0.25；NoToneMapping；SRGB；DPR≤1.5。

### `js/combat.js`
```js
createCombat({world, state, view, audio, net}) -> {
  player:{x,y,z,rot,hp,stamina,energy,shield,iframe, ...},
  enemies:[], bosses:[],
  update(dt, input), attack(kind), castSkill(), castBurst(), dodge(), switchTo(i),
  damage(target, {atk,mult,elem,crit,source}), applyElement(target,elem),
  spawnEnemy(defId,x,z,opts), spawnBoss(chapter,x,z), killAll(), snapshot()
}
```
纯数学 + 位置；渲染通过 `view.*` 与 `bus`。反应表按 §5。

### `js/gacha.js`
```js
pull(bannerId,count), pityInfo(), simulate(n) // 测试用，不写 state
```
概率：0.6%，74 起每抽 +6.2%，90 硬保底；4★ 5.1%，10 抽必出；限定 50/50，歪了下次必中；单抽 160。

### `js/content.js`（content-agent）
```js
export const NPCS = { c1:[{id,name,title,elem,color,lines:[...]}], ... }
export const DIALOGUES = { c1:{intro:[{who,text}],midway:[],boss:[],after:[]}, ... }
export const QUESTS = [ {id,chapter,act,title,desc,steps:[{type,target,n,hint,marker:{x,z}}],rewards:{primogems,mora,exp,item}} ]
export const SPAWNS = { c1:[{defId,x,z,n}], ... }
```
约束：4 章 × 4 幕 = 16 幕，每幕 1 条任务、4–6 步，step 类型只用五种；每章 3 NPC；文本原创中文，不出现原神专名。

### `js/audio.js`（audio-agent）
```js
audio.init(), resume(), setVolume(kind,v), muted, setMuted(v)
play(name,opts), music(mood), update(dt), dispose()
```
纯 WebAudio 程序化；无用户手势不报错；切歌不爆音。

### `js/net.js`
```js
net.init(), host(code), join(code), close(), send(msg), status, onMessage
```
WebRTC DataChannel；公共 MQTT-over-WS 信令（手写最小 MQTT 3.1.1，无第三方库）；失败 6s 内 `net:status error`，UI 隐藏入口。

## 5. 元素反应（冻结，不许调）

| id | 组合 | 倍率 | 附加 |
|---|---|---|---|
| vaporize | 火↔水 | 火打水 1.5 / 水打火 1.7 | — |
| melt | 火↔冰 | 火打冰 1.6 / 冰打火 1.9 | — |
| overload | 火↔雷 | 1.5 | AoE 70 |
| superconduct | 冰↔雷 | 1.15 | 减抗 0.4，8s |
| electrocharged | 水↔雷 | 1.25 | DoT 12/s，4s |
| bloom | 水↔草 | 1.3 | — |
| aggravate | 雷↔草 | 1.45 | — |
| burning | 火↔草 | 1.2 | DoT 9/s，4s |
| swirl | 风+任意 | 1.0 | 传播到 6m 内 3 个目标 |
| crystallize | 岩+任意 | 1.0 | 护盾 = 0.18×ATK |

## 6. 手感参数（冻结）

相机阻尼 12/s；前瞻 `speed*0.12` 上限 120px（世界 1.2m）；拖动后 1.2s 回正；攻击输入缓冲 120ms；命中顿帧 60–90ms；屏震 3px/120ms；闪避 0.35s 无敌；普攻三段窗口 0.6s；重击长按 350ms；自动索敌 260px（远程 360px），锁定保持 2.5s。

## 7. 调试 API（浏览器测试依赖）

`window.AE = { game, state, bus, view, combat, world, ui, net, debug }`
`debug`：`start()`, `teleport(x,z)`, `give(n)`, `spawn(defId,x,z)`, `killAll()`, `setView('3d'|'2d')`, `openPanel(name)`, `closePanel()`, `questJump(chapter)`, `fps()`, `snapshot()`, `setTime(h)`, `godMode(bool)`。
所有 debug 调用必须容错，不 throw。

## 8. 性能预算

draw call ≤220；三角 ≤350k；DPR≤1.5（手机 1.25）；纹理单张 ≤1024、总 ≤8MB；首屏 gz ≤1.2MB；常驻 <350MB。
每帧不 new 对象；粒子对象池；`InstancedMesh.frustumCulled=false` 仅草。
低端自动降档：<32fps → 关阴影 → DPR 1.0 → 草 3000 → 雾 80m。

## 9. 约定

- 版本唯一来源 `js/data.js` 的 `APP_VERSION`；标题页/设置页读它。
- 不写真实姓名/邮箱；commit 作者 `tianyueshuping18 <tianyueshuping18@users.noreply.github.com>`。
- 只追加，不 force push；`.nojekyll` 必须在根。
- 任何模块被 import 时不得 throw；无用户手势时 audio 静默。
