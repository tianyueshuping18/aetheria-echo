// Aetheria Echo — 启动、主循环、输入、交互、联机同步
import { APP_VERSION, CHAR_BY_ID, CHAPTERS, CHAPTER_BY_ID, ENEMY_BY_ID, DIALOGUES, GUIDE, NPCS } from './data.js';
import {
  state, save, resetSave, currentQuest, questStep, questEvent, acceptQuest,
  unlockWaypoint, openChest, activateMonument, partyIds, activeCharId, ensureQuest,
} from './state.js';
import { World } from './world.js';
import { ThreeView } from './three-view.js';
import { TwoView } from './two-view.js';
import { createCombat } from './combat.js';
import { audio } from './audio.js';
import { UI } from './ui.js';
import { net } from './net.js';
import { account } from './account.js';
import { bus, clamp } from './util.js';

const $ = id => document.getElementById(id);

class Game {
  constructor() {
    this.bus = bus;
    globalThis.__AE_BUS__ = bus;
    this.applyProfileDef();
    account.init();
    this.creating = false;
    this.creatingFromGame = false;
    this.previewGender = state.player.gender || 'female';
    this.previewYaw = 0;
    this.tutorial = { active: false, step: 0, actions: {}, look: 0, delay: 0 };
    this.started = false;
    this.viewMode = state.settings.view === '2d' ? '2d' : '3d';
    this.spawned = new Set();
    this.spawnedChapter = 0;
    this.currentChapter = 1;
    this.keys = new Set();
    this.pressed = new Set();
    this.pendingSwitch = null;
    this.mouse = { left: false, right: false, downAt: 0 };
    this.shift = { down: false, at: 0 };
    this.interactable = null;
    this.lastSnap = null;
    this.fps = 60;
    this.fpsAcc = 0; this.fpsFrames = 0;
    this.lowFrames = 0;
    this.saveAcc = 0;
    this.musicAcc = 0;
    this.netAcc = 0;
    this.netBossAcc = 0;
    this.gotoSeen = new Set();
    this.effQuality = 'high';

    this.view = new ThreeView($('gl'), { quality: this.qualityHint() });
    this.effQuality = this.view.quality;
    this.world = new World(this.view.scene, { quality: this.effQuality });
    this.view.buildWorld(this.world);
    this.combat = createCombat({ world: this.world, view: this.view, audio, net });
    this.twoView = new TwoView($('gl2d'));
    this.ui = new UI(this);
    this.view.setActiveChar(CHAR_BY_ID[activeCharId()], activeCharId());
    this.lastSnap = this.combat.snapshot();
    this.applyView();
    this.bindInput();
    this.bindGameEvents();
    this.exposeDebug();
    this.ui.setCoopAvailable(net.supported);
    if (state.settings.showFps) this.ui.el.fps.classList.remove('hidden');
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  qualityHint() {
    if (state.settings.quality !== 'auto') return state.settings.quality;
    return (navigator.maxTouchPoints > 0 && window.innerWidth < 1100) ? 'medium' : 'high';
  }

  // ── 生命周期 ───────────────────────────────────────────
  start(mode = 'continue') {
    if (this.started) return;
    this.started = true;
    audio.init(); audio.resume();
    audio.music('explore');
    ensureQuest();
    this.applyProfileDef();
    if (!state.party.includes('traveler')) { state.party[0] = 'traveler'; state.active = 0; }
    this.combat.godMode = false;
    let ch = clamp(state.quests.chapter || 1, 1, 4);
    const c = CHAPTER_BY_ID[ch];
    if (ch > 1 && c) this.combat.setPos(c.waypoint.x, c.waypoint.z + 2);
    else this.combat.setPos(0, 6);
    this.view.setActiveChar(CHAR_BY_ID[activeCharId()], activeCharId());
    this.view.cameraRig.yaw = Math.PI; this.view.cameraRig.pitch = 0.24; this.view.cameraRig.dist = 5.6;
    this.enterChapter(ch, true);
    if (state.tutorial.done && !this.tutorial.active && !this.spawned.has('starter1')) {
      this.spawned.add('starter1');
      this.combat.spawnEnemy('anemo_slime', -6, 0, { chapter: 1 });
      this.combat.spawnEnemy('anemo_slime', -8, 5, { chapter: 1 });
      this.combat.spawnEnemy('dendro_slime', 8, 10, { chapter: 1 });
      this.combat.spawnEnemy('raider', 12, 2, { chapter: 1 });
    }
    save();
    setTimeout(() => { if (state.player.created && !state.tutorial.done && !this.tutorial.active) this.startTutorial(); }, 320);
  }

  toTitle() {
    this.started = false;
    this.tutorial.active = false;
    this.ui.endTutorial();
    this.combat.godMode = false;
    net.close();
    this.view.removeRemote();
    this.ui.showTitle();
    audio.music('menu');
  }

  enterChapter(ch, force = false) {
    if (!ch || ch < 1 || ch > 4) return;
    const changed = this.currentChapter !== ch;
    this.currentChapter = ch;
    this.world.setChapter(ch);
    this.combat.setChapter(ch);
    if (!force && this.spawnedChapter === ch) return;
    this.spawnedChapter = ch;
    if (!this.spawned.has('ch' + ch)) {
      this.spawned.add('ch' + ch);
      const c = CHAPTER_BY_ID[ch];
      if (c) {
        for (const grp of c.spawns || []) {
          const def = ENEMY_BY_ID[grp.defId];
          if (!def || def.boss) continue;
          const n = Math.max(1, grp.n || 1);
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, r = Math.random() * 5;
            this.combat.spawnEnemy(grp.defId, grp.x + Math.cos(a) * r, grp.z + Math.sin(a) * r, { chapter: ch });
          }
        }
      }
    }
    // 清理上一章普通怪，保留 Boss
    this.combat.enemies = this.combat.enemies.filter(e => e.boss || e.dead || e.chapter === ch);
    if (changed && this.started) this.ui.toast(`进入 ${CHAPTER_BY_ID[ch]?.name || ''}`);
  }

  warmQuest() {
    const q = currentQuest();
    if (q && q.chapter === this.currentChapter) return;
    // 若本章没有激活任务，尝试接本章第一条未完成任务
    if (state.quests.chapter < this.currentChapter) {
      state.quests.chapter = this.currentChapter;
      state.quests.active = null;
      ensureQuest();
    }
  }

  teleport(x, z, chapter) {
    this.combat.setPos(x, z);
    if (chapter) { this.enterChapter(chapter, true); this.combat.setPos(x, z); }
    this.view.vfx('switch', x, this.world.heightAt(x, z) + 1, z, '#8fe3ff');
    save();
  }

  // ── 输入 ───────────────────────────────────────────────
  bindInput() {
    const canvas = $('gl');
    window.addEventListener('keydown', e => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.repeat) { this.keys.add(e.code); return; }
      this.keys.add(e.code);
      if (['Space', 'KeyE', 'KeyQ', 'KeyF', 'KeyV', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space') this.pressed.add('Space');
      if (e.code === 'KeyE') this.pressed.add('KeyE');
      if (e.code === 'KeyQ') this.pressed.add('KeyQ');
      if (e.code === 'KeyF') this.pressed.add('KeyF');
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { this.shift.down = true; this.shift.at = e.timeStamp || performance.now(); }
      if (e.code === 'KeyV') this.setView(this.viewMode === '3d' ? '2d' : '3d');
      if (e.code === 'Middle' || e.code === 'KeyT') this.pressed.add('LockOn');
      if (/^Digit[1-4]$/.test(e.code)) this.pendingSwitch = +e.code.slice(5) - 1;
      if (e.code === 'KeyM') this.ui.openPanel('map');
      if (e.code === 'KeyB') this.ui.openPanel('bag');
      if (e.code === 'KeyC') this.ui.openPanel('character');
      if (e.code === 'KeyG') this.ui.openPanel('gacha');
      if (e.code === 'Escape') {
        if (document.pointerLockElement) document.exitPointerLock?.();
        else if (!this.ui.isModal()) this.ui.openPanel('menu');
      }
    });
    window.addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        const held = (e.timeStamp || performance.now()) - this.shift.at;
        if (this.shift.down && held < 190) this.pressed.add('ShiftTap');
        this.shift.down = false;
      }
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.shift.down = false; this.mouse.left = false; this.mouse.right = false; });

    canvas.addEventListener('mousedown', e => {
      if (!this.started || this.ui.isModal() || this.ui.isMobile) return;
      if (document.pointerLockElement !== canvas) {
        try { canvas.requestPointerLock(); } catch {}
        return;
      }
      if (e.button === 0) {
        this.mouse.left = true; this.mouse.downAt = performance.now();
      } else if (e.button === 2) {
        this.mouse.right = true;
      } else if (e.button === 1) {
        e.preventDefault(); this.pressed.add('LockOn');
      }
    });
    window.addEventListener('mouseup', e => {
      if (e.button === 0) {
        if (this.mouse.left && performance.now() - this.mouse.downAt < 350) this.pressed.add('MouseLeft');
        this.mouse.left = false;
      }
      if (e.button === 2) this.mouse.right = false;
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('mousemove', e => {
      if (document.pointerLockElement === canvas && this.started) {
        this.view.cameraRig.look(e.movementX, e.movementY);
        if (this.tutorial.active) this.tutorial.look += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
      }
    });
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.view.cameraRig.zoom(e.deltaY); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      document.body.classList.toggle('locked', !!document.pointerLockElement);
    });
    window.addEventListener('beforeunload', () => { save(); account.saveCurrent(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); account.saveCurrent(); } });
  }

  buildInput(dt) {
    const k = this.keys, m = this.ui.mobile, now = performance.now();
    let fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) - (m.moveY || 0);
    let side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + (m.moveX || 0);
    fwd = clamp(fwd, -1, 1); side = clamp(side, -1, 1);
    const yaw = this.view.cameraRig.yaw;
    const wx = Math.sin(yaw) * fwd + Math.cos(yaw) * side;
    const wz = Math.cos(yaw) * fwd - Math.sin(yaw) * side;
    if (m.lookX || m.lookY) { if (this.tutorial.active) this.tutorial.look += Math.abs(m.lookX) + Math.abs(m.lookY); this.view.cameraRig.look(m.lookX, m.lookY); m.lookX = 0; m.lookY = 0; }
    if (m.zoom) { this.view.cameraRig.zoom(m.zoom * 40); m.zoom = 0; }
    this.view.cameraRig.sens = state.settings.sensitivity || 1;
    const shiftHeld = this.shift.down && now - this.shift.at > 180;
    const sprint = (shiftHeld || m.sprint || (m.sprintBurst > 0)) && !this.ui.isModal();
    if (m.sprintBurst > 0) m.sprintBurst = Math.max(0, m.sprintBurst - dt);
    const heavyHeld = this.mouse.right || (this.mouse.left && now - this.mouse.downAt > 350) || m.heavyHeld;
    return {
      moveX: wx, moveZ: wz, moveForward: fwd,
      sprint,
      jump: this.pressed.has('Space') || m.jump,
      attack: this.pressed.has('MouseLeft') || m.attack,
      heavyHeld,
      skill: this.pressed.has('KeyE') || m.skill,
      burst: this.pressed.has('KeyQ') || m.burst,
      dodge: this.pressed.has('ShiftTap') || m.dodge,
      lockOn: this.pressed.has('LockOn') || m.lockOn,
      switch: this.pendingSwitch,
      aim: m.aim != null ? m.aim : null,
      autoAim: true,
    };
  }

  clearEdges() {
    this.pressed.clear();
    this.pendingSwitch = null;
    const m = this.ui.mobile;
    m.attack = false; m.skill = false; m.burst = false; m.dodge = false;
    m.jump = false; m.interact = false; m.lockOn = false; m.aim = null;
  }


  // ── 档案 / 创建 / 教程 ─────────────────────────────────
  applyProfileDef() {
    const t = CHAR_BY_ID.traveler;
    if (!t) return;
    t.gender = state.player.gender === 'male' ? 'male' : 'female';
    t.name = state.player.name || '旅者';
  }

  openCreate() {
    this.creating = true;
    this.creatingFromGame = this.started;
    this.previewGender = state.player.gender || 'female';
    this.previewYaw = 0;
    this.applyProfileDef();
    this.ui.showCreate();
    this.ui.el.panel.classList.add('hidden');
    this.panelOpen = false;
    if (this.started) {
      this.previewSavedChar = activeCharId();
      const p = this.combat.player;
      this.view.setActiveChar(CHAR_BY_ID.traveler, 'traveler');
      if (this.view.activeRig) this.view.activeRig.root.position.set(p.x, p.y, p.z);
    } else {
      this.combat.setPos(0, 6);
      this.view.setActiveChar(CHAR_BY_ID.traveler, 'traveler');
      if (this.view.activeRig) this.view.activeRig.root.position.set(0, 2.4, 6);
    }
    this.previewYaw = 0;
    this.view.cameraRig.yaw = 0;
    this.view.cameraRig.pitch = 0.04;
    this.view.cameraRig.dist = 3.1;
    this.view.setPreviewLight(true, this.combat.player.x, this.combat.player.z);
    this.view.cameraRig.lookT = 999;
  }

  closeCreate() {
    this.creating = false;
    this.view.setPreviewLight(false);
    this.ui.hideCreate();
    this.view.setPreviewLight(false);
    if (this.creatingFromGame) {
      this.creatingFromGame = false;
      this.ui.el.hud.classList.remove('hidden');
      this.ui.el.mobile.classList.toggle('hidden', !this.ui.isMobile);
      this.view.setActiveChar(CHAR_BY_ID[activeCharId()], activeCharId());
      this.view.cameraRig.dist = 5.6;
    } else {
      this.view.cameraRig.yaw = Math.PI;
      this.view.cameraRig.pitch = 0.24;
      this.view.cameraRig.dist = 5.6;
      this.ui.showTitle();
    }
  }

  setPreviewGender(g) {
    state.player.gender = g === 'male' ? 'male' : 'female';
    this.previewGender = state.player.gender;
    this.applyProfileDef();
    this.view.rebuildChar('traveler');
    this.view.setActiveChar(CHAR_BY_ID.traveler, 'traveler');
    const p = this.started ? this.combat.player : { x: 0, y: 2.4, z: 6 };
    if (this.view.activeRig) this.view.activeRig.root.position.set(p.x, p.y, p.z);
    this.view.cameraRig.yaw = 0;
    this.view.cameraRig.dist = 3.1;
  }

  confirmCreate(name, gender) {
    state.player.name = String(name || '旅者').trim().slice(0, 12) || '旅者';
    state.player.gender = gender === 'male' ? 'male' : 'female';
    state.player.created = true;
    this.applyProfileDef();
    state.chars.traveler.owned = true;
    if (!this.creatingFromGame) {
      if (!state.party.includes('traveler')) state.party[0] = 'traveler';
      state.active = state.party.indexOf('traveler') >= 0 ? state.party.indexOf('traveler') : 0;
    }
    save();
    this.view.rebuildChar('traveler');
    this.ui.buildParty(true);
    this.creating = false;
    this.ui.hideCreate();
    this.view.setPreviewLight(false);
    if (this.creatingFromGame) {
      this.creatingFromGame = false;
      this.ui.el.hud.classList.remove('hidden');
      this.view.setActiveChar(CHAR_BY_ID[activeCharId()], activeCharId());
      this.view.cameraRig.dist = 5.6;
      this.ui.toast(`已更新：${state.player.name}`, 'ok');
      return;
    }
    this.ui.hideTitle();
    this.start('new');
    setTimeout(() => { if (!state.tutorial.done) this.startTutorial(); }, 260);
  }

  tutorialSteps() {
    const mobile = this.ui.isMobile;
    if (mobile) return [
      { id: 'move', title: '移动', text: '左半屏按下出现摇杆，向前推走向木桩。', keys: ['左摇杆'], target: '#joy-zone' },
      { id: 'camera', title: '视角', text: '右半屏拖动转视角，双指可以缩放。', keys: ['右半屏拖动'], target: '#look-zone' },
      { id: 'attack', title: '普攻', text: '点右下「攻」打木桩，连点打出三段。', keys: ['攻'], target: '#btn-attack' },
      { id: 'heavy', title: '重击', text: '按住「攻」0.35 秒，松手打出重击。', keys: ['长按攻'], target: '#btn-attack' },
      { id: 'skill', title: '元素战技', text: '点「E」释放元素战技；按住拖动可以瞄准。', keys: ['E'], target: '#btn-skill' },
      { id: 'burst', title: '元素爆发', text: '点「Q」释放元素爆发（能量已充满）。', keys: ['Q'], target: '#btn-burst' },
      { id: 'dodge', title: '闪避', text: '点「闪」闪避，0.35 秒无敌。', keys: ['闪'], target: '#btn-dodge' },
      { id: 'jump', title: '跳跃 / 风之翼', text: '点「跳」跳跃，空中再点一次展开风之翼。', keys: ['跳'], target: '#btn-jump' },
      { id: 'switch', title: '切换角色', text: '点击底部队伍头像切换角色。', keys: ['队伍头像'], target: '#party' },
      { id: 'interact', title: '交互', text: '靠近锚点/宝箱时，点右侧「F」；宝箱、方碑、NPC 都用它。', keys: ['F'], target: '#btn-interact' },
      { id: 'map', title: '地图', text: '点右上「图」打开地图；再点一次关闭。', keys: ['图'], target: '.m-icon[data-panel="map"]' },
      { id: 'finish', title: '出发', text: '教程完成。跟着左上任务提示，去点亮第一座方碑。', keys: [] },
    ];
    return [
      { id: 'move', title: '移动', text: '按住 W A S D 走向训练木桩。', keys: ['W', 'A', 'S', 'D'] },
      { id: 'camera', title: '视角', text: '移动鼠标转动视角；点击画面可以锁定指针，Esc 释放。', keys: ['鼠标'] },
      { id: 'attack', title: '普攻', text: '用左键攻击木桩；连续点击打出三段。', keys: ['左键'] },
      { id: 'heavy', title: '重击', text: '按住左键 0.35 秒，松手打出重击。', keys: ['长按左键'] },
      { id: 'skill', title: '元素战技', text: '按 E 释放元素战技。', keys: ['E'] },
      { id: 'burst', title: '元素爆发', text: '按 Q 释放元素爆发（能量已充满）。', keys: ['Q'] },
      { id: 'dodge', title: '闪避', text: '按一下 Shift 闪避，0.35 秒无敌；按住 Shift 疾跑。', keys: ['Shift'] },
      { id: 'jump', title: '跳跃 / 风之翼', text: '按空格跳跃，空中再按一次展开风之翼。', keys: ['空格'] },
      { id: 'switch', title: '切换角色', text: '按 1–4 切换队伍角色。', keys: ['1', '2', '3', '4'] },
      { id: 'interact', title: '交互', text: '走到出生点旁的传送锚点，按 F 解锁；宝箱、方碑、NPC 都用 F。', keys: ['F'] },
      { id: 'map', title: '地图', text: '按 M 打开地图；M 或 Esc 关闭。', keys: ['M'] },
      { id: 'finish', title: '出发', text: '教程完成。跟着左上任务提示，去点亮第一座方碑。', keys: [] },
    ];
  }

  startTutorial() {
    if (this.tutorial.active) return;
    if (!state.player.created) { this.openCreate(); this.ui.toast('先创建你的回响者', 'warn'); return; }
    if (!this.started) {
      this.ui.hideTitle();
      this.start('continue');
    }
    this.creating = false;
    this.ui.hideCreate();
    this.ui.hideTitle();
    const device = this.ui.isMobile ? 'mobile' : 'desktop';
    this.currentChapter = 1;
    this.world.setChapter(1);
    this.combat.setChapter(1);
    this.combat.enemies = [];
    this.combat.godMode = true;
    this.combat.setPos(0, 4.2);
    this.combat.player.rot = Math.PI;
    this.combat.player.energy = this.combat.player.energyMax;
    const dummy = this.combat.spawnEnemy('training_dummy', 2.6, 4.6, { chapter: 1 });
    if (dummy) { dummy.hp = 999999; dummy.maxHP = 999999; dummy.guard = 1; dummy.awake = true; }
    this.tutorial = {
      active: true, step: 0, device, actions: {}, look: 0, delay: 0,
      startX: 0, startZ: 4.2, startActive: state.active,
    };
    state.tutorial.done = false;
    this.view.cameraRig.yaw = Math.PI;
    this.view.cameraRig.pitch = 0.22;
    this.view.cameraRig.dist = 5.2;
    this.view.setPreviewLight(false);
    this.ui.startTutorial(this.tutorialSteps(), device);
    this.ui.toast('教程中不会倒下 · 可以随时跳过', '');
    save();
  }

  tutorialTick(dt) {
    const tut = this.tutorial;
    if (!tut.active) return;
    const steps = this.tutorialSteps();
    const s = steps[tut.step];
    if (!s) return;
    const p = this.combat.player;
    let ok = false;
    if (s.id === 'move') ok = Math.hypot(p.x - tut.startX, p.z - tut.startZ) > 1.4;
    else if (s.id === 'camera') ok = tut.look > 140;
    else if (s.id === 'attack') ok = !!tut.actions.attack;
    else if (s.id === 'heavy') ok = !!tut.actions.heavy;
    else if (s.id === 'skill') ok = !!tut.actions.skill;
    else if (s.id === 'burst') ok = !!tut.actions.burst;
    else if (s.id === 'dodge') ok = !!tut.actions.dodge || p.iframe > 0.2;
    else if (s.id === 'jump') ok = !!tut.actions.jump || !p.grounded;
    else if (s.id === 'switch') ok = state.active !== tut.startActive || !!tut.actions.switch;
    else if (s.id === 'interact') ok = !!tut.actions.interact;
    else if (s.id === 'map') ok = this.ui.panelOpen && this.ui.panelName === 'map';
    if (ok) this.tutorialNext();
    else tut.delay = 0;
  }

  tutorialNext() {
    if (!this.tutorial.active) return;
    const steps = this.tutorialSteps();
    if (this.tutorial.step >= steps.length - 1) { this.finishTutorial(false); return; }
    if (steps[this.tutorial.step].id === 'map') this.ui.closePanel();
    this.tutorial.step += 1;
    this.tutorial.delay = 0;
    this.ui.setTutorialStep(this.tutorial.step);
    this.ui.toast('好，下一步', '');
  }

  finishTutorial(skipped = false) {
    if (!this.tutorial.active) return;
    this.tutorial.active = false;
    state.tutorial.done = true;
    this.combat.godMode = false;
    this.combat.enemies = this.combat.enemies.filter(e => e.defId !== 'training_dummy');
    this.ui.endTutorial();
    this.view.cameraRig.dist = 5.6;
    if (!this.spawned.has('starter1')) {
      this.spawned.add('starter1');
      this.combat.spawnEnemy('anemo_slime', -6, 0, { chapter: 1 });
      this.combat.spawnEnemy('anemo_slime', -8, 5, { chapter: 1 });
      this.combat.spawnEnemy('dendro_slime', 8, 10, { chapter: 1 });
      this.combat.spawnEnemy('raider', 12, 2, { chapter: 1 });
    }
    save();
    this.ui.toast(skipped ? '已跳过教程 · 按 M 看地图，跟着任务走' : '教程完成 · 回响者，出发吧', 'ok');
  }

  // ── 交互 / 任务 ────────────────────────────────────────
  doInteract() {
    if (this.tutorial.active) this.tutorial.actions.interact = true;
    const it = this.interactable;
    if (!it) return;
    const ch = it.chapter || this.world.chapter || 1;
    if (it.kind === 'npc') {
      const npc = it.npc || NPCS[`c${ch}`]?.find(n => n.id === it.id) || (it.id === 'guide' ? GUIDE : null);
      this.talkTo(npc, ch);
    } else if (it.kind === 'chest') {
      const r = openChest(it.id, ch, { primogems: 20, mora: 600, items: { crystal: 1 } });
      if (r) {
        this.world.refreshChests(true);
        this.view.vfx('skill', it.x, this.world.heightAt(it.x, it.z) + 0.6, it.z, '#ffd98a', { radius: 1.6 });
        this.ui.toast(`宝箱：+${r.primogems} 原石 · +${r.mora} 摩拉`, 'ok');
        audio.play('chest', { volume: 0.5 });
      }
    } else if (it.kind === 'monument') {
      const ok = activateMonument(it.id, ch);
      if (ok) {
        this.world.setMonumentLit(it.id, true);
        this.view.vfx('burst', it.x, this.world.heightAt(it.x, it.z) + 1, it.z, '#ffd98a', { radius: 4 });
        this.ui.toast('方碑亮起 · 本章进度已记录', 'ok');
        audio.play('levelup', { volume: 0.5 });
      }
    } else if (it.kind === 'waypoint') {
      const ok = unlockWaypoint(it.id);
      this.ui.toast(ok ? '传送锚点已解锁 · 地图 M 可传送' : '锚点已解锁', 'ok');
      audio.play('pickup', { volume: 0.4 });
    } else if (it.kind === 'boss') {
      if (state.world.bosses.includes(ch)) { this.ui.toast('此处的碑座已经安静了'); return; }
      this.combat.spawnBoss(ch);
      audio.play('boss', { volume: 0.6 });
    }
  }

  talkTo(npc, ch) {
    if (!npc) return;
    const q = currentQuest();
    const st = questStep(q);
    const isTarget = q && st && st.type === 'talk' && st.target === npc.id && q.chapter === ch;
    const dlgSet = DIALOGUES[`c${ch}`];
    const pname = state.player.name || '旅者';
    const greet = { who: npc.id, text: npc.id === 'guide' ? `墨把风帽往后推了推：「${pname}，你来了。风把你的名字带回来了。」` : `${npc.name}抬头看见你：「${pname}，你来了。」` };
    let lines = (npc.lines || []).slice(0, 2).map(t => ({ who: npc.id, text: t }));
    if (npc.id === 'guide') {
      lines = dlgSet?.intro || [{ who: 'guide', text: '风把路吹开了。往西南走，先去界桩。' }];
    } else if (isTarget) {
      const q2 = q.act === 1 ? dlgSet?.intro : q.act === 2 ? dlgSet?.midway : q.act === 3 ? dlgSet?.midway : dlgSet?.boss;
      if (q2 && q2.length) lines = q2;
    }
    lines = [greet, ...lines];
    this.ui.showDialog(lines, () => {
      if (isTarget) {
        questEvent('talk', npc.id, ch, 1);
        this.ui.toast('对话已记录', '');
      }
      save();
    });
  }

  updateInteraction() {
    const p = this.combat.player;
    this.interactable = this.world.nearestInteractable(p.x, p.z, 3.3);
    if (this.pressed.has('KeyF') || this.ui.mobile.interact) this.doInteract();
  }

  updateQuestGoto() {
    const q = currentQuest();
    if (!q) return;
    const st = questStep(q);
    if (!st || st.type !== 'goto' || !st.marker) return;
    const p = this.combat.player;
    const d = Math.hypot(st.marker.x - p.x, st.marker.z - p.z);
    if (d < 4.2) {
      const key = `${q.id}:${state.quests.step}`;
      if (this.gotoSeen.has(key)) return;
      this.gotoSeen.add(key);
      questEvent('goto', st.target, q.chapter, 1);
      if (st.target === 'wp') {
        const c = CHAPTER_BY_ID[q.chapter];
        if (c && Math.hypot(c.waypoint.x - p.x, c.waypoint.z - p.z) < 12) unlockWaypoint(`wp_c${q.chapter}`);
      }
      this.ui.toast('抵达目标地点', 'ok');
      this.view.vfx('ring', st.marker.x, this.world.heightAt(st.marker.x, st.marker.z) + 0.2, st.marker.z, '#ffd98a');
    }
  }

  checkBoss() {
    const ch = this.world.chapter;
    const c = CHAPTER_BY_ID[ch];
    if (!c || !c.bossPos) return;
    if (state.world.bosses.includes(ch)) return;
    if (this.combat.boss && !this.combat.boss.dead) return;
    const p = this.combat.player;
    const d = Math.hypot(c.bossPos.x - p.x, c.bossPos.z - p.z);
    if (d < 9.5) {
      this.combat.spawnBoss(ch);
      this.ui.toast(`${c.boss.name} 苏醒 · 小心红圈`, 'boss');
      audio.play('boss', { volume: 0.7 });
    }
  }

  // ── 主循环 ─────────────────────────────────────────────
  loop(now) {
    requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(0.05, Math.max(0.0001, raw));
    this.fpsAcc += raw; this.fpsFrames += 1;
    if (this.fpsAcc > 0.5) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0; this.fpsFrames = 0;
      this.ui.fps = this.fps;
      this.autoQuality(dt);
    }
    if (this.ui.portrait) { this.clearEdges(); return; }
    if (this.creating) {
      this.previewYaw += dt * 0.12;
      this.view.cameraRig.yaw = this.previewYaw;
    }
    if (!this.started && !this.creating) {
      this.view.cameraRig.yaw += dt * 0.045;
      this.view.update(dt, this.lastSnap, { moving: 0 });
      if (this.viewMode === '3d') this.view.render();
      else { this.twoView.render(this.lastSnap, this.world, this.questMarker()); }
      this.clearEdges();
      return;
    }
    if (!this.creating && !this.ui.isModal()) {
      const input = this.buildInput(dt);
      this.lastInput = input;
      if (this.tutorial.active) {
        const a = this.tutorial.actions;
        if (input.attack) a.attack = true;
        if (input.jump) a.jump = true;
        if (input.dodge) a.dodge = true;
        if (input.skill) a.skill = true;
        if (input.burst) a.burst = true;
        if (input.switch != null) a.switch = true;
      } this.updates = (this.updates || 0) + 1;
      const steps = Math.min(12, Math.max(1, Math.ceil(raw / 0.034)));
      const sdt = Math.min(0.4, raw) / steps;
      const still = { moveX: input.moveX, moveZ: input.moveZ, sprint: input.sprint, heavyHeld: input.heavyHeld, autoAim: true };
      for (let si = 0; si < steps; si++) {
        this.combat.update(sdt, si === 0 ? input : still);
      }
      if (this.tutorial.active) {
        const p = this.combat.player, a = this.tutorial.actions;
        if (p.attackKind === 'heavy' && p.attackT > 0) a.heavy = true;
        if (p.skillCd > 0) a.skill = true;
        if (p.burstT > 0) a.burst = true;
        if (p.iframe > 0) a.dodge = true;
        if (!p.grounded) a.jump = true;
      }
      this.updateInteraction();
      this.updateQuestGoto();
      this.world.syncQuestNPC(currentQuest(), questStep());
      const ch = this.world.chapterAt(this.combat.player.x, this.combat.player.z);
      if (ch && ch !== this.currentChapter) this.enterChapter(ch);
      if (this.currentChapter) this.checkBoss();
      this.clearEdges();
      this.saveAcc += dt;
      if (this.saveAcc > 12) { this.saveAcc = 0; save(); account.saveCurrent(); }
      this.musicAcc += dt;
      if (this.musicAcc > 2) {
        this.musicAcc = 0;
        const near = this.combat.enemies.some(e => !e.dead && Math.hypot(e.x - this.combat.player.x, e.z - this.combat.player.z) < 22);
        const mood = this.combat.boss ? 'boss' : near ? 'battle' : 'explore';
        audio.music(mood);
      }
      this.updateNet(dt);
    } else {
      this.clearEdges();
    }
    this.tutorialTick(dt);
    this.lastSnap = this.combat.snapshot();
    this.ui.update(this.lastSnap, dt);
    this.view.update(dt, this.lastSnap, { moving: this.combat.player.moving, moveForward: 1 });
    if (this.viewMode === '3d') this.view.render();
    else this.twoView.render(this.lastSnap, this.world, this.questMarker());
  }

  questMarker() {
    const q = currentQuest();
    const st = questStep(q);
    return st && st.marker ? st.marker : null;
  }

  autoQuality(dt) {
    if (state.settings.quality !== 'auto') return;
    if (this.fps < 30) this.lowFrames += 1;
    else this.lowFrames = Math.max(0, this.lowFrames - 0.5);
    if (this.lowFrames > 5) {
      this.lowFrames = 0;
      const next = this.effQuality === 'high' ? 'medium' : this.effQuality === 'medium' ? 'low' : 'low';
      if (next !== this.effQuality) this.setQuality('auto');
    }
  }

  applyView() {
    const gl = $('gl'), g2 = $('gl2d');
    if (this.viewMode === '2d') {
      gl.classList.add('hidden'); g2.classList.remove('hidden');
      this.twoView.resize();
    } else {
      gl.classList.remove('hidden'); g2.classList.add('hidden');
      this.view.resize();
    }
  }

  setView(mode) {
    this.viewMode = mode === '2d' ? '2d' : '3d';
    state.settings.view = this.viewMode;
    this.applyView();
    this.ui.toast(this.viewMode === '2d' ? '2D 战术视图' : '3D 第三人称', '');
    this.ui.el.controlsHint = null;
    save();
    bus.emit('view:change', { view: this.viewMode });
  }

  setQuality(q) {
    state.settings.quality = q;
    const prev = this.effQuality;
    let eff = q;
    if (q === 'auto') {
      if (this.fps < 30 || prev === 'low') eff = prev === 'high' ? 'medium' : 'low';
      else eff = (navigator.maxTouchPoints > 0 && window.innerWidth < 1100) ? 'medium' : 'high';
    }
    if (eff === this.effQuality && q === 'auto' && prev === 'low') return;
    this.effQuality = eff;
    this.view.setQuality(eff);
    this.world.setQuality(eff);
    save();
  }

  syncSkillNames() { this.ui.syncSkillNames(); }

  requestSwitch(i) {
    if (this.ui.isModal()) return;
    this.combat.switchTo(i);
  }

  // ── 联机 ───────────────────────────────────────────────
  updateNet(dt) {
    if (net.status !== 'online') return;
    this.combat.netClient = !net.isHost;
    this.netAcc += dt;
    this.netBossAcc += dt;
    if (this.netAcc > 0.066) {
      this.netAcc = 0;
      const p = this.combat.player;
      net.send({
        t: 'state',
        player: { x: p.x, y: p.y, z: p.z, rot: p.rot, state: p.state, speed: p.speed, attackT: p.attackT, charId: p.charId },
      });
      if (!net.isHost) {
        const b = this.combat.boss;
        if (b && this._lastBossHp !== b.hp) {
          this._lastBossHp = b.hp;
        }
      }
    }
    if (net.isHost && this.netBossAcc > 0.15) {
      this.netBossAcc = 0;
      const b = this.combat.boss;
      if (b && !b.dead) net.send({ t: 'boss', hp: b.hp, maxHP: b.maxHP, phase: b.phase, name: b.name, x: b.x, z: b.z, chapter: b.chapter });
    }
  }

  onNet(msg) {
    if (!msg) return;
    if (msg.t === 'state' && msg.player) {
      this.view.syncRemote(msg.player);
    } else if (msg.t === 'hit') {
      if (net.isHost && this.combat.boss && !this.combat.boss.dead) {
        this.combat.rawDamage(this.combat.boss, Math.max(1, Math.round(msg.dmg || 1)), msg.elem || 'physical', false);
      }
    } else if (msg.t === 'boss' && !net.isHost) {
      let b = this.combat.boss;
      if (!b && msg.x != null) { b = this.combat.spawnBoss(msg.chapter || this.world.chapter, msg.x, msg.z); }
      if (b) { b.hp = Math.max(1, msg.hp); b.maxHP = msg.maxHP || b.maxHP; b.phase = msg.phase || b.phase; b.awake = true; }
    } else if (msg.t === 'bossDead' && !net.isHost) {
      const b = this.combat.boss;
      if (b && !b.dead) { b.hp = 0; this.combat.netClient = false; this.combat.killEnemy(b); this.combat.netClient = true; }
    } else if (msg.t === 'hello' && msg.charId) {
      const def = CHAR_BY_ID[msg.charId];
      if (def) this.view.setRemoteChar(def, msg.charId);
    } else if (msg.t === 'bye') {
      this.view.removeRemote();
    }
  }

  bindGameEvents() {
    net.onMessage = msg => this.onNet(msg);
    bus.on('char:switch', p => {
      const def = CHAR_BY_ID[p.to];
      if (def) this.view.setActiveChar(def, p.to);
    });
    bus.on('boss:end', () => {
      this.ui.hideBoss();
      if (net.status === 'online' && net.isHost) net.send({ t: 'bossDead' });
      const ch = this.world.chapter;
      const c = CHAPTER_BY_ID[ch];
      this.ui.toast(`${c?.boss.name || 'Boss'} 已被击败 · 下一章已解锁`, 'boss');
      audio.music('explore');
    });
    bus.on('hit', p => {
      if (net.status === 'online' && !net.isHost && this.combat.boss && p.target === this.combat.boss.id) {
        net.send({ t: 'hit', dmg: p.dmg, elem: p.elem });
      }
    });
    bus.on('ui:toast', p => { if (p.kind === 'boss') audio.play('boss', { volume: 0.4 }); });
  }

  // ── 调试 API ───────────────────────────────────────────
  exposeDebug() {
    const game = this;
    const debug = {
      start() { if (!game.started) game.start('continue'); game.ui.hideTitle(); return true; },
      teleport(x, z, ch) { game.teleport(+x || 0, +z || 0, ch ? +ch : null); return game.combat.player; },
      give(n = 1600) { state.player.primogems += +n || 0; return state.player.primogems; },
      spawn(defId, x, z) { return game.combat.spawnEnemy(defId, +x || 0, +z || 0, { chapter: game.world.chapter }); },
      killAll() { game.combat.killAll(); return true; },
      setView(v) { game.setView(v); return game.viewMode; },
      openPanel(name) { game.ui.openPanel(name); return true; },
      closePanel() { game.ui.closePanel(); return true; },
      questJump(ch) {
        state.quests.chapter = clamp(+ch || 1, 1, 4); state.quests.active = null; ensureQuest();
        const c = CHAPTER_BY_ID[state.quests.chapter];
        if (c) game.teleport(c.waypoint.x, c.waypoint.z + 2, c.id);
        return currentQuest()?.id;
      },
      fps() { return game.fps; },
      snapshot() { return game.combat.snapshot(); },
      godMode(v = true) { game.combat.godMode = !!v; return game.combat.godMode; },
      spawnBoss(ch) { return game.combat.spawnBoss(+ch || game.world.chapter); },
      stats() { return { ...game.view.stats(), fps: game.fps, quality: game.effQuality, view: game.viewMode }; },
      save() { save(); return true; },
      setQuality(q) { game.setQuality(q); return game.effQuality; },
      boss() { return game.combat.boss ? { hp: game.combat.boss.hp, maxHP: game.combat.boss.maxHP } : null; },
    };
    const AE = {
      game, view: this.view, world: this.world, combat: this.combat, ui: this.ui,
      net, audio, account, bus, debug,
      get state() { return state; },
    };
    window.AE = AE;
  }
}

const game = new Game();
window.__AE_GAME__ = game;
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
