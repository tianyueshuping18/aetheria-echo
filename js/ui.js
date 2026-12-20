// Aetheria Echo — DOM UI / HUD / 面板 / 移动端控制
import {
  APP_VERSION, CHARS, CHAR_BY_ID, WEAPONS, WEAPON_BY_ID, CHAPTERS, CHAPTER_BY_ID,
  GACHA, BANNERS, ELEMENTS, CONSTELLATION_EFFECTS, CONSTELLATION_NAMES, TIPS, GUIDE,
  ASCENSION, LEVEL_CAP, TALENT_COST, NPCS, QUESTS,
} from './data.js';
import {
  state, charStats, expNeed, ascend, upgradeTalent, equipWeapon, refineWeapon,
  setPartySlot, partyIds, currentQuest, questStep, chapterQuests, exportSave, importSave,
  resetSave, itemName, activeCharId,
} from './state.js';
import { pityInfo, pull } from './gacha.js';
import { fmt, fmtCompact, clamp, TAU } from './util.js';
import { net } from './net.js';
import { account } from './account.js';
import { makeWorldMap } from './two-view.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const npcName = id => id === 'guide' ? GUIDE.name : (Object.values(NPCS).flat().find(n => n.id === id)?.name || id);
const npcOf = id => id === 'guide' ? GUIDE : Object.values(NPCS).flat().find(n => n.id === id) || { name: id, color: '#d8c8a8' };

export class UI {
  constructor(game) {
    this.game = game;
    this.panelOpen = false;
    this.panelName = '';
    this.dialogOpen = false;
    this.dialogLines = [];
    this.dialogIndex = 0;
    this.dialogDone = null;
    this.titleVisible = true;
    this.isMobile = false;
    this.portrait = false;
    this.partySig = '';
    this.lastMini = 0;
    this.lastFpsT = 0;
    this.fps = 60;
    this.gachaResults = [];
    this.selectedChar = 'jin';
    this.coopOk = true;
    this.mapCanvasBuilt = null;
    this.mobile = {
      moveX: 0, moveY: 0, lookX: 0, lookY: 0, zoom: 0,
      sprint: false, sprintBurst: 0, attack: false, heavyHeld: false,
      skill: false, burst: false, dodge: false, jump: false, interact: false,
      lockOn: false, aim: null,
    };
    this.joy = { id: null, x: 0, y: 0, t: 0, lastTap: 0, baseX: 0, baseY: 0 };
    this.aim = { id: null, startX: 0, startY: 0, angle: null, canceled: false, action: '' };
    this.look = { id: null, x: 0, y: 0, pointers: new Map(), pinch: 0 };
    this.init();
  }

  init() {
    this.el = {
      hud: $('hud'), title: $('title'), loading: $('loading'), mobile: $('mobile'),
      primogems: $('primogems'), mora: $('mora'), chapName: $('chap-name'), chapSub: $('chap-sub'),
      party: $('party'), hpFill: $('hp-fill'), hpText: $('hp-text'), staminaFill: $('stamina-fill'),
      energyFill: $('energy-fill'), playerName: $('player-name'), bossBar: $('boss-bar'),
      bossName: $('boss-name'), bossFill: $('boss-fill'), bossPhase: $('boss-phase'),
      bossPoiseFill: $('boss-poise-fill'), bossLine: $('boss-line'), bossLineText: $('boss-line-text'), saveIndicator: $('save-indicator'),
      questTitle: $('quest-title'), questStep: $('quest-step'), questDist: $('quest-dist'),
      interact: $('interact-prompt'), interactLabel: $('interact-label'), fps: $('fps'),
      skillCd: $('cd-skill'), skillCdT: $('cd-skill-t'), burstCd: $('cd-burst'), burstCdT: $('cd-burst-t'),
      slotSkill: $('slot-skill'), slotBurst: $('slot-burst'), minimap: $('minimap'),
      toast: $('toast-layer'), panel: $('panel'), panelTitle: $('panel-title'), panelTabs: $('panel-tabs'),
      panelBody: $('panel-body'), dialog: $('dialog'), dialogWho: $('dialog-who'), dialogText: $('dialog-text'),
      dialogHint: $('dialog-hint'), lockHint: $('lock-hint'), titleVersion: $('title-version'),
      titleTip: $('title-tip'), rotate: $('rotate'),
      create: $('create'), ccName: $('cc-name'),
      tutorial: $('tutorial'), tutStep: $('tut-step'), tutTitle: $('tut-title'), tutText: $('tut-text'),
      tutKeys: $('tut-keys'), tutDots: $('tut-dots'), tutDevice: $('tut-device'),
    };
    this.el.titleVersion.textContent = 'v' + APP_VERSION;
    this.el.loading.classList.add('done');
    setTimeout(() => this.el.loading.classList.add('hidden'), 600);
    this.isMobile = (navigator.maxTouchPoints > 0 && window.innerWidth < 1100) || /[?&]mobile=1/.test(location.search);
    this.setMobile(this.isMobile);
    this.bindTitle();
    this.bindPanels();
    this.bindMobile();
    this.bindKeys();
    this.bindBus();
    this.buildParty();
    this.setTip();
    $('btn-continue')?.classList.toggle('hidden', !state.player.created);
    setInterval(() => this.setTip(), 9000);
    this.checkOrientation();
    window.addEventListener('resize', () => { this.checkOrientation(); this.game.view?.resize?.(); this.game.twoView?.resize?.(); });
    document.addEventListener('pointerdown', () => {
      this.game.audio?.init?.();
      this.game.audio?.resume?.();
      if (this.isMobile && screen.orientation?.lock) {
        try { screen.orientation.lock('landscape').catch(() => {}); } catch {}
      }
    }, { once: true });
  }

  // ── 标题 ───────────────────────────────────────────────
  bindTitle() {
    $('btn-start').addEventListener('click', () => {
      if (!state.player.created) { this.game.openCreate(); return; }
      this.hideTitle(); this.game.start('continue');
    });
    $('btn-continue').addEventListener('click', () => {
      if (!state.player.created) { this.game.openCreate(); return; }
      this.hideTitle(); this.game.start('continue');
    });
    $('btn-title-settings')?.addEventListener('click', () => this.openPanel('menu'));
    $('btn-title-coop')?.addEventListener('click', () => this.openPanel('coop'));
    $('cc-back')?.addEventListener('click', () => { this.game.closeCreate(); this.showTitle(); });
    $('cc-confirm')?.addEventListener('click', () => {
      const name = ($('cc-name').value || '').trim().slice(0, 12);
      if (!name) { this.toast('先给自己取个名字', 'warn'); return; }
      this.game.confirmCreate(name, this.game.previewGender || state.player.gender);
    });
    $('cc-name')?.addEventListener('keydown', e => { if (e.key === 'Enter') $('cc-confirm')?.click(); });
    document.querySelectorAll('.gender-card').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('.gender-card').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      this.game.setPreviewGender(b.dataset.gender);
    }));
    $('tut-next')?.addEventListener('click', () => this.game.tutorialNext());
    $('tut-skip')?.addEventListener('click', () => this.game.finishTutorial(true));
  }
  setTip() {
    if (!this.el.titleTip) return;
    this.el.titleTip.textContent = '提示：' + TIPS[(Math.random() * TIPS.length) | 0];
  }
  hideTitle() {
    this.titleVisible = false;
    this.el.title.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
    this.el.mobile.classList.toggle('hidden', !this.isMobile);
  }
  showTitle() {
    this.titleVisible = true;
    this.el.create.classList.add('hidden');
    this.el.tutorial.classList.add('hidden');
    const cb = $('btn-continue'); if (cb) cb.classList.toggle('hidden', !state.player.created);
    this.el.title.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.mobile.classList.add('hidden');
    this.closePanel(true);
  }

  // ── 创建 / 教程 ───────────────────────────────────────
  showCreate() {
    this.el.tutorial.classList.add('hidden');
    this.el.title.classList.add('hidden');
    this.el.hud.classList.add('hidden');
    this.el.mobile.classList.add('hidden');
    this.el.create.classList.remove('hidden');
    this.titleVisible = false;
    const name = $('cc-name');
    if (name) name.value = state.player.name || '旅者';
    document.querySelectorAll('.gender-card').forEach(b => b.classList.toggle('active', b.dataset.gender === (state.player.gender || 'female')));
  }
  hideCreate() {
    this.el.create.classList.add('hidden');
  }
  startTutorial(steps, device) {
    this.tutSteps = steps || [];
    this.tutIndex = 0;
    this.el.tutorial.classList.remove('hidden');
    this.el.tutDevice.textContent = device === 'mobile' ? '手机 · 横屏' : '桌面 · 键鼠';
    this.renderTutorial();
  }
  setTutorialStep(i) {
    this.tutIndex = i;
    this.renderTutorial();
  }
  renderTutorial() {
    const s = this.tutSteps && this.tutSteps[this.tutIndex];
    if (!s) return;
    this.el.tutStep.textContent = `${this.tutIndex + 1} / ${this.tutSteps.length}`;
    this.el.tutTitle.textContent = s.title;
    this.el.tutText.textContent = s.text;
    this.el.tutKeys.innerHTML = (s.keys || []).map(k => `<kbd>${esc(k)}</kbd>`).join('');
    this.el.tutDots.innerHTML = this.tutSteps.map((_, i) => `<i class="${i <= this.tutIndex ? 'on' : ''}"></i>`).join('');
    document.querySelectorAll('.tut-target').forEach(e => e.classList.remove('tut-target'));
    if (s.target) { const el = document.querySelector(s.target); if (el) el.classList.add('tut-target'); }
    const next = $('tut-next');
    if (next) next.textContent = this.tutIndex >= this.tutSteps.length - 1 ? '完成' : '下一步';
  }
  endTutorial() {
    this.el.tutorial.classList.add('hidden');
    document.querySelectorAll('.tut-target').forEach(e => e.classList.remove('tut-target'));
    this.tutSteps = null;
  }

  setCoopAvailable(ok) {
    this.coopOk = ok;
    const b = $('btn-title-coop');
    if (b) b.classList.toggle('hidden', !ok);
    if (this.panelOpen && this.panelName === 'menu') this.renderMenu();
  }

  // ── 总线 ───────────────────────────────────────────────
  bindBus() {
    const g = this.game;
    g.bus.on('ui:toast', p => this.toast(p.text, p.kind));
    g.bus.on('ui:dialog', p => this.showDialog(p.lines, p.onDone));
    g.bus.on('ui:panel', p => this.openPanel(p.name));
    g.bus.on('boss:spawn', p => this.showBoss(p));
    g.bus.on('boss:end', () => this.hideBoss());
    g.bus.on('boss:phase', p => { if (this.el.bossPhase) this.el.bossPhase.textContent = p.phase === 2 ? '二阶段 · 怒' : '一阶段'; this.toast(`${p.name} 进入第二阶段`, 'boss'); });
    g.bus.on('boss:stagger', p => { this.toast(`${p.name} 失衡 · 3 秒内伤害 +35%`, 'boss'); });
    g.bus.on('boss:mechanic', p => this.toast(p.text || '', 'boss'));
    g.bus.on('boss:line', p => this.showBossLine(p));
    g.bus.on('save', () => { this.el.saveIndicator.classList.add('show'); clearTimeout(this._saveT); this._saveT = setTimeout(() => this.el.saveIndicator.classList.remove('show'), 1100); });
    g.bus.on('net:status', p => this.onNetStatus(p));
    g.bus.on('quest:complete', p => {
      const r = p.rewards || {};
      this.toast(`任务完成：${p.quest.title} · +${r.primogems || 0} 原石`, 'ok');
      g.audio?.play('levelup', { volume: 0.6 });
    });
    g.bus.on('char:switch', () => { this.buildParty(true); this.syncSkillNames(); });
  }

  toast(text, kind = '') {
    if (!text) return;
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = text;
    this.el.toast.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .4s'; }, 2200);
    setTimeout(() => el.remove(), 2700);
  }

  // ── 帧更新 ─────────────────────────────────────────────
  update(snap, dt) {
    if (!snap) return;
    const g = this.game;
    const p = snap.player;
    this.el.primogems.textContent = fmtCompact(state.player.primogems);
    this.el.mora.textContent = fmtCompact(state.player.mora);
    const ch = CHAPTER_BY_ID[g.world?.chapter || 1];
    if (ch) {
      this.el.chapName.textContent = ch.name;
      this.el.chapSub.textContent = `第${['一', '二', '三', '四'][ch.id - 1]}章 · ${ch.acts[0].name.split(' · ')[1] || ''}`;
    }
    this.el.hpFill.style.width = clamp(p.hp / Math.max(1, p.maxHP) * 100, 0, 100) + '%';
    this.el.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHP}`;
    this.el.staminaFill.style.width = clamp(p.stamina / 100 * 100, 0, 100) + '%';
    this.el.energyFill.style.width = clamp(p.energy / Math.max(1, p.energyMax) * 100, 0, 100) + '%';
    const c = CHAR_BY_ID[p.charId];
    this.el.playerName.textContent = `${c?.name || ''} · Lv.${state.chars[p.charId]?.level || 1}`;
    // 技能 CD
    const skCd = p.skillCd || 0, skMax = p.skillCdMax || 0;
    const pct = skMax > 0 ? clamp(skCd / skMax, 0, 1) : 0;
    this.el.skillCd.style.setProperty('--p', (pct * 360) + 'deg');
    this.el.skillCdT.textContent = skCd > 0.05 ? skCd.toFixed(1) : '';
    this.el.slotSkill.classList.toggle('ready', skCd <= 0.05);
    const bReady = p.energy >= p.energyMax;
    this.el.slotBurst.classList.toggle('ready', bReady);
    this.el.burstCd.style.setProperty('--p', (bReady ? 0 : (1 - p.energy / p.energyMax) * 360) + 'deg');
    this.el.burstCdT.textContent = bReady ? '' : Math.floor(p.energy) + '';
    // 队伍
    const sig = partyIds().join(',') + ':' + state.active;
    if (sig !== this.partySig) this.buildParty();
    else this.updatePartyHP(snap);
    // Boss
    if (snap.boss) {
      this.el.bossBar.classList.remove('hidden');
      this.el.bossName.textContent = snap.boss.name;
      this.el.bossFill.style.width = clamp(snap.boss.hp / snap.boss.maxHP * 100, 0, 100) + '%';
      this.el.bossPhase.textContent = snap.boss.staggerT > 0 ? `失衡 ${snap.boss.staggerT.toFixed(1)}s` : snap.boss.phase === 2 ? '二阶段 · 怒' : '一阶段';
      if (this.el.bossPoiseFill) this.el.bossPoiseFill.style.width = (snap.boss.staggerT > 0 ? 0 : clamp((snap.boss.poise || 0) / Math.max(1, snap.boss.poiseMax || 1) * 100, 0, 100)) + '%';
    } else this.el.bossBar.classList.add('hidden');
    // 任务
    const q = currentQuest();
    const st = questStep(q);
    if (q && st) {
      const have = state.quests.counters[`c${q.chapter}:${st.type}:${st.target}`] || 0;
      this.el.questTitle.textContent = `${q.title} · ${q.act}/${4}`;
      this.el.questStep.textContent = `${st.hint || this.stepLabel(st)}（${Math.min(have, st.n)}/${st.n}）`;
      const marker = st.marker;
      if (marker) {
        const d = Math.round(Math.hypot(marker.x - p.x, marker.z - p.z));
        this.el.questDist.textContent = `目标距离 ${d}m`;
      } else this.el.questDist.textContent = '';
    } else if (q) {
      this.el.questTitle.textContent = q.title;
      this.el.questStep.textContent = '回响已记录，等待下一步';
    } else {
      this.el.questTitle.textContent = '本章已完成';
      this.el.questStep.textContent = '前往下一章，或自由探索';
    }
    // 交互
    const it = g.interactable;
    if (it) {
      this.el.interact.classList.remove('hidden');
      this.el.interactLabel.textContent = it.label;
      $('btn-interact')?.classList.remove('hidden');
    } else {
      this.el.interact.classList.add('hidden');
      $('btn-interact')?.classList.add('hidden');
    }
    this.el.lockHint.classList.toggle('hidden', !snap.lockId);
    // fps
    this.el.fps.textContent = Math.round(this.fps);
    this.el.fps.classList.toggle('hidden', !state.settings.showFps);
    // 小地图
    const now = performance.now();
    if (now - this.lastMini > 110) { this.lastMini = now; this.drawMinimap(snap); }
    this.syncSkillNames();
  }

  stepLabel(st) {
    return ({ goto: '前往目标', talk: '与目标交谈', kill: '击败敌人', collect: '打开宝箱', use: '点亮方碑' })[st.type] || st.type;
  }

  syncSkillNames() {
    const c = CHAR_BY_ID[activeCharId()];
    if (!c) return;
    const sn = this.el.slotSkill.querySelector('.skill-name');
    const bn = this.el.slotBurst.querySelector('.skill-name');
    if (sn) sn.textContent = c.skill.name;
    if (bn) bn.textContent = c.burst.name;
    if (this.el.slotSkill) this.el.slotSkill.style.borderColor = c.accent + '99';
    if (this.el.slotBurst) this.el.slotBurst.style.borderColor = c.accent + 'aa';
  }

  buildParty(force = false) {
    const ids = partyIds();
    const sig = ids.join(',') + ':' + state.active;
    if (!force && sig === this.partySig) return;
    this.partySig = sig;
    this.el.party.innerHTML = '';
    ids.forEach((id, i) => {
      const c = CHAR_BY_ID[id];
      if (!c) return;
      const el = document.createElement('div');
      el.className = 'party-slot' + (i === state.active ? ' active' : '');
      el.dataset.i = i;
      el.innerHTML = `<div class="num">${i + 1}</div><div class="pc" style="--el:${c.accent}66"><span style="color:${c.accent}">${c.name}</span></div><div class="hpmini"><i style="width:100%"></i></div><div class="pname">${c.title}</div>`;
      el.addEventListener('click', () => this.game.requestSwitch(i));
      this.el.party.appendChild(el);
    });
    this.updatePartyHP(this.game.lastSnap || { player: { hp: 1, maxHP: 1 } });
  }
  updatePartyHP(snap) {
    const ids = partyIds();
    Array.from(this.el.party.children).forEach((el, i) => {
      const id = ids[i];
      const cs = state.chars[id];
      const st = charStats(id);
      let hp = st ? st.maxHP : 1;
      if (i === state.active && snap?.player) hp = snap.player.maxHP;
      const cur = i === state.active && snap?.player ? snap.player.hp : (cs && cs.hp ? cs.hp : hp);
      const fill = el.querySelector('.hpmini i');
      if (fill) fill.style.width = clamp(cur / Math.max(1, hp) * 100, 0, 100) + '%';
      el.classList.toggle('active', i === state.active);
    });
  }

  drawMinimap(snap) {
    const g = this.el.minimap?.getContext('2d');
    if (!g) return;
    if (!this.miniMapImg) this.miniMapImg = makeWorldMap(480);
    const W = this.el.minimap.width, H = this.el.minimap.height;
    const p = snap.player;
    g.clearRect(0, 0, W, H);
    g.save();
    g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 2, 0, TAU); g.clip();
    g.fillStyle = '#0a1014'; g.fillRect(0, 0, W, H);
    const span = 150;
    const sx = clamp(p.x + 240 - span / 2, 0, 480 - span);
    const sz = clamp(p.z + 240 - span / 2, 0, 480 - span);
    g.drawImage(this.miniMapImg, sx, sz, span, span, 0, 0, W, H);
    const scale = W / span;
    const mapX = x => (x - (sx - 240)) * scale;
    const mapY = z => (z - (sz - 240)) * scale;
    for (const it of this.game.world?.interactables || []) {
      if (!this.game.world.isActive(it)) continue;
      if (it.kind === 'waypoint') { g.fillStyle = '#8fe3ff'; g.beginPath(); g.arc(mapX(it.x), mapY(it.z), 3.5, 0, TAU); g.fill(); }
      else if (it.kind === 'boss') { g.strokeStyle = '#ff7a5a'; g.beginPath(); g.arc(mapX(it.x), mapY(it.z), 5, 0, TAU); g.stroke(); }
    }
    for (const e of snap.enemies) {
      if (e.dead) continue;
      g.fillStyle = e.boss ? '#ff8a5a' : '#e05a4a';
      g.beginPath(); g.arc(mapX(e.x), mapY(e.z), e.boss ? 4.5 : 2.2, 0, TAU); g.fill();
    }
    const q = currentQuest();
    const st = questStep(q);
    if (st?.marker) {
      g.fillStyle = '#ffd98a';
      g.beginPath(); g.arc(mapX(st.marker.x), mapY(st.marker.z), 4 + Math.sin(performance.now() / 300) * 1, 0, TAU); g.fill();
    }
    g.save();
    g.translate(mapX(p.x), mapY(p.z));
    g.rotate(p.rot + Math.PI);
    g.fillStyle = '#fff3d6';
    g.beginPath(); g.moveTo(0, -6); g.lineTo(4, 5); g.lineTo(0, 3); g.lineTo(-4, 5); g.closePath(); g.fill();
    g.restore();
    g.restore();
    g.strokeStyle = 'rgba(232,198,122,.45)'; g.lineWidth = 1;
    g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 2, 0, TAU); g.stroke();
  }

  // ── 对话 ───────────────────────────────────────────────
  showDialog(lines, onDone) {
    if (!lines) return;
    this.dialogLines = Array.isArray(lines) ? lines : [{ who: 'guide', text: String(lines) }];
    this.dialogIndex = 0;
    this.dialogDone = onDone || null;
    this.dialogOpen = true;
    this.el.dialog.classList.remove('hidden');
    this.renderDialogLine();
    this.game.audio?.play('uiClick', { volume: 0.3 });
  }
  renderDialogLine() {
    const line = this.dialogLines[this.dialogIndex];
    if (!line) { this.finishDialog(); return; }
    const who = typeof line === 'string' ? '' : line.who;
    this.el.dialogWho.textContent = who ? npcName(who) : '';
    this.el.dialogWho.style.color = npcOf(who).color || 'var(--gold)';
    const text = String(typeof line === 'string' ? line : line.text || '').replace(/\{name\}/g, state.player.name || '旅者');
    this.typeText(text);
  }
  typeText(text) {
    clearInterval(this._typeTimer);
    this.el.dialogText.textContent = '';
    let i = 0;
    this._typing = true;
    this._typeTimer = setInterval(() => {
      i += 1;
      this.el.dialogText.textContent = text.slice(0, i);
      if (i >= text.length) { clearInterval(this._typeTimer); this._typing = false; }
    }, 16);
  }
  advanceDialog() {
    if (!this.dialogOpen) return;
    if (this._typing) {
      clearInterval(this._typeTimer);
      this._typing = false;
      const line = this.dialogLines[this.dialogIndex];
      this.el.dialogText.textContent = String(typeof line === 'string' ? line : line.text || '').replace(/\{name\}/g, state.player.name || '旅者');
      return;
    }
    this.dialogIndex++;
    if (this.dialogIndex >= this.dialogLines.length) this.finishDialog();
    else this.renderDialogLine();
  }
  finishDialog() {
    this.dialogOpen = false;
    clearInterval(this._typeTimer);
    this.el.dialog.classList.add('hidden');
    const done = this.dialogDone;
    this.dialogDone = null;
    if (done) { try { done(); } catch (e) { console.warn(e); } }
  }

  // ── 面板 ───────────────────────────────────────────────
  bindPanels() {
    $('panel-close').addEventListener('click', () => this.closePanel());
    this.el.panel.addEventListener('click', e => { if (e.target === this.el.panel) this.closePanel(); });
    for (const [id, name] of [['btn-map', 'map'], ['btn-bag', 'bag'], ['btn-char', 'character'], ['btn-gacha', 'gacha'], ['btn-menu', 'menu']]) {
      $(id)?.addEventListener('click', () => this.openPanel(name));
    }
    document.querySelectorAll('.m-icon[data-panel]').forEach(b => b.addEventListener('click', () => this.openPanel(b.dataset.panel)));
    this.el.dialog.addEventListener('click', () => this.advanceDialog());
  }

  openPanel(name) {
    this.panelName = name;
    this.panelOpen = true;
    this.el.panel.classList.remove('hidden');
    this.el.panelTabs.innerHTML = '';
    const titles = { character: '角色', bag: '背包', map: '地图', gacha: '祈愿', menu: '设置', coop: '联机' };
    this.el.panelTitle.textContent = titles[name] || '';
    if (name === 'character') this.renderCharacter();
    else if (name === 'bag') this.renderBag();
    else if (name === 'map') this.renderMap();
    else if (name === 'gacha') this.renderGacha();
    else if (name === 'menu') this.renderMenu();
    else if (name === 'coop') this.renderCoop();
    this.game.audio?.play('uiClick', { volume: 0.2 });
  }
  closePanel(force = false) {
    if (!this.panelOpen && !force) return;
    this.panelOpen = false;
    this.el.panel.classList.add('hidden');
    this.game.audio?.play('uiClick', { volume: 0.18 });
  }
  isModal() { return this.panelOpen || this.dialogOpen; }

  renderCharacter() {
    if (!CHAR_BY_ID[this.selectedChar]) this.selectedChar = activeCharId();
    const ids = CHARS.map(c => c.id);
    const list = ids.map(id => {
      const c = CHAR_BY_ID[id], cs = state.chars[id];
      return `<div class="char-card ${id === this.selectedChar ? 'active' : ''}" data-char="${id}" style="--el:${c.accent}"><div class="char-orb" style="color:${c.accent}">${c.name}</div><div><div class="cn">${c.name} · ${c.title}</div><div class="cs">Lv.${cs.level} · C${cs.constellation} · ${'★'.repeat(c.rarity)}</div></div></div>`;
    }).join('');
    const c = CHAR_BY_ID[this.selectedChar], cs = state.chars[this.selectedChar], st = charStats(this.selectedChar);
    const cap = LEVEL_CAP[cs.ascension];
    const need = expNeed(cs.level);
    const a = ASCENSION[Math.min(6, cs.ascension)];
    const canAsc = cs.ascension < 6 && cs.level >= cap;
    const con = cs.constellation;
    const talents = ['normal', 'skill', 'burst'];
    const tNames = { normal: '普攻', skill: '战技', burst: '爆发' };
    this.el.panelBody.innerHTML = `
      <div class="char-layout">
        <div class="char-list">${list}</div>
        <div>
          <div class="char-hero">
            <div class="char-big" style="--el:${c.accent};color:${c.accent}">${c.name}</div>
            <div class="char-info"><h3>${c.name} · ${c.title}</h3><div class="sub">${'★'.repeat(c.rarity)} ${ELEMENTS[c.elem].name} · ${c.weapon} · 命座 C${con}</div>
              <div style="margin-top:8px;font-size:11px;color:var(--muted)">Lv.${cs.level} / ${cap} · EXP ${cs.exp} / ${cs.level >= cap ? '—' : need}</div>
              <div class="bar" style="margin-top:5px;width:220px"><i style="width:${cs.level >= cap ? 100 : cs.exp / need * 100}%;background:linear-gradient(90deg,#8a6a3a,#e8c67a)"></i></div>
            </div>
          </div>
          <div class="stat-grid">
            <div class="stat"><div class="k">生命</div><div class="v">${fmt(st.maxHP)}</div></div>
            <div class="stat"><div class="k">攻击</div><div class="v">${fmt(st.atk)}</div></div>
            <div class="stat"><div class="k">防御</div><div class="v">${fmt(st.def)}</div></div>
            <div class="stat"><div class="k">暴击率</div><div class="v">${(st.critRate * 100).toFixed(1)}%</div></div>
            <div class="stat"><div class="k">暴击伤害</div><div class="v">${(st.critDmg * 100).toFixed(0)}%</div></div>
            <div class="stat"><div class="k">元素加成</div><div class="v">${(st.elemBonus * 100).toFixed(0)}%</div></div>
          </div>
          <div class="row"><span class="lbl">突破 ${cs.ascension}/6 · 上限 Lv.${cap}</span>
            <button class="btn" data-act="ascend" ${canAsc ? '' : 'disabled'}>${cs.ascension >= 6 ? '已满' : `突破 · ${a.mats && Object.entries(a.mats).map(([k, v]) => `${itemName(k)}×${v}`).join(' ')} / ${fmt(a.mora)} 摩拉`}</button></div>
          <div class="row"><span class="lbl">天赋（每级 +9%）</span><span></span></div>
          <div class="talent">${talents.map(k => `<div class="t"><b>${cs.talent[k]}</b>${tNames[k]}<br><button class="btn" data-act="talent" data-key="${k}" ${cs.talent[k] >= 10 ? 'disabled' : ''} style="margin-top:5px;padding:2px 7px;font-size:9px">升级</button></div>`).join('')}</div>
          <div class="row" style="margin-top:10px"><span class="lbl">命座 C1–C6</span><span style="color:var(--gold);font-size:10px">${con}/6</span></div>
          <div class="const-list">${CONSTELLATION_EFFECTS.map(e => `<div class="const ${con >= e.n ? 'on' : ''}"><b>${CONSTELLATION_NAMES[e.n - 1]}</b>${e.label}</div>`).join('')}</div>
          <div class="row" style="margin-top:10px"><span class="lbl">队伍位置</span><span style="display:flex;gap:5px">${[0,1,2,3].map(slot => `<button class="btn" data-act="party" data-slot="${slot}" style="padding:3px 9px">${slot + 1}</button>`).join('')}</span></div>
          <div class="row" style="margin-top:10px"><span class="lbl">武器</span><span style="font-size:10px;color:var(--muted)">${c.weapon}</span></div>
          ${WEAPONS.filter(w => w.type === c.weapon && (state.weapons[w.id]?.count || 0) > 0).map(w => `<div class="weapon-line"><div><div class="wn">${w.name} <span class="wr">${'★'.repeat(w.rarity)} R${state.weapons[w.id].refine}</span></div><div style="font-size:10px;color:var(--muted)">${w.passive}</div></div><div style="display:flex;gap:6px">${cs.weapon === w.id ? '<span style="color:var(--gold);font-size:10px">已装备</span>' : `<button class="btn" data-act="equip" data-w="${w.id}">装备</button>`}<button class="btn" data-act="refine" data-w="${w.id}" ${state.weapons[w.id].count < 2 || state.weapons[w.id].refine >= 5 ? 'disabled' : ''}>精炼</button></div></div>`).join('')}
        </div>
      </div>`;
    this.el.panelBody.querySelectorAll('[data-char]').forEach(el => el.addEventListener('click', () => { this.selectedChar = el.dataset.char; this.renderCharacter(); }));
    this.el.panelBody.querySelectorAll('[data-act]').forEach(el => el.addEventListener('click', () => this.charAction(el)));
  }

  charAction(el) {
    const act = el.dataset.act;
    let r = null;
    if (act === 'ascend') r = ascend(this.selectedChar);
    else if (act === 'talent') r = upgradeTalent(this.selectedChar, el.dataset.key);
    else if (act === 'equip') r = equipWeapon(this.selectedChar, el.dataset.w);
    else if (act === 'refine') r = refineWeapon(el.dataset.w);
    else if (act === 'party') { setPartySlot(+el.dataset.slot, this.selectedChar); r = { ok: true }; this.buildParty(true); }
    if (r && !r.ok) this.toast(r.error, 'warn');
    else if (r && r.ok) { this.toast('完成', 'ok'); this.game.combat?.invalidateStats?.(); this.game.audio?.play('levelup', { volume: 0.4 }); }
    this.renderCharacter();
    this.buildParty(true);
  }

  renderBag() {
    const inv = state.inventory;
    const items = [
      ['crystal', '回响结晶', '突破材料 · 从宝箱与精英身上获得'],
      ['shard', '碑片', '突破材料 · 苍岩台地特产'],
      ['sigil', '地脉符', '突破材料 · 点亮方碑获得'],
      ['book', '教导之书', '天赋升级材料'],
      ['ore', '星铁矿石', '高阶突破材料'],
    ];
    this.el.panelBody.innerHTML = `
      <div class="bag-grid">${items.map(([k, n, d]) => `<div class="inv-item"><span class="c">${inv[k] || 0}</span><div class="n">${n}</div><div class="q">${d}</div></div>`).join('')}
      <div class="inv-item"><span class="c">${fmtCompact(state.player.mora)}</span><div class="n">摩拉</div><div class="q">通用货币</div></div>
      <div class="inv-item"><span class="c">${fmtCompact(state.player.primogems)}</span><div class="n">原石</div><div class="q">祈愿货币 · 单抽 ${GACHA.cost}</div></div></div>
      <div class="row" style="margin-top:16px"><span class="lbl">武器库</span><span style="font-size:10px;color:var(--muted)">重复武器可精炼</span></div>
      <div class="bag-grid" style="margin-top:8px">${WEAPONS.map(w => {
        const own = state.weapons[w.id] || { count: 0, refine: 1 };
        if (!own.count) return '';
        return `<div class="inv-item"><span class="c">×${own.count}</span><div class="n">${w.name}</div><div class="q">${'★'.repeat(w.rarity)} · ${w.type} · R${own.refine} · ATK ${w.atk}</div></div>`;
      }).join('')}</div>
      <div style="margin-top:14px;font-size:11px;color:var(--muted)">统计：击杀 ${state.stats.kills} · Boss ${state.stats.bosses} · 宝箱 ${state.stats.chests} · 祈愿 ${state.stats.wishes} · 倒下 ${state.stats.deaths}</div>`;
  }

  renderMap() {
    if (!this.mapCanvasBuilt) this.mapCanvasBuilt = makeWorldMap(480);
    this.el.panelBody.innerHTML = `
      <div class="map-wrap">
        <canvas id="map-canvas" width="560" height="560"></canvas>
        <div class="map-legend">
          <div><span class="legend-dot" style="background:#8fe3ff"></span>传送锚点（点击可传送）</div>
          <div><span class="legend-dot" style="background:#e8c67a"></span>元素方碑</div>
          <div><span class="legend-dot" style="background:#d8a850"></span>宝箱</div>
          <div><span class="legend-dot" style="background:#ff7a5a"></span>Boss 碑座</div>
          <div><span class="legend-dot" style="background:#c8e8c0"></span>NPC</div>
          <div style="margin-top:10px;color:var(--paper)">${CHAPTERS.map(c => `${c.name}：${chapterQuests(c.id).filter(q => state.quests.completed.includes(q.id)).length}/4 幕`).join('<br>')}</div>
          <div style="margin-top:10px;color:var(--muted);font-size:10px">点击锚点传送；未解锁的锚点需先走近按 F。</div>
        </div>
      </div>`;
    const cv = $('map-canvas');
    const g = cv.getContext('2d');
    g.drawImage(this.mapCanvasBuilt, 0, 0, 560, 560);
    const sc = 560 / 480;
    const X = x => (x + 240) * sc, Z = z => (z + 240) * sc;
    for (const it of this.game.world?.interactables || []) {
      if (it.kind === 'npc') continue;
      const active = this.game.world.isActive(it);
      let color = it.kind === 'waypoint' ? '#8fe3ff' : it.kind === 'monument' ? '#e8c67a' : it.kind === 'chest' ? '#d8a850' : '#ff7a5a';
      if (!active) color = '#555';
      g.fillStyle = color;
      g.beginPath(); g.arc(X(it.x), Z(it.z), it.kind === 'waypoint' ? 6 : 4, 0, TAU); g.fill();
      if (it.kind === 'waypoint') { g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.arc(X(it.x), Z(it.z), 10, 0, TAU); g.stroke(); }
    }
    const p = this.game.combat?.player;
    if (p) {
      g.save(); g.translate(X(p.x), Z(p.z)); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 7); g.lineTo(0, 4); g.lineTo(-6, 7); g.closePath(); g.fill(); g.restore();
    }
    cv.addEventListener('click', e => {
      const r = cv.getBoundingClientRect();
      const mx = (e.clientX - r.left) / r.width * 480 - 240;
      const mz = (e.clientY - r.top) / r.height * 480 - 240;
      for (const it of this.game.world?.interactables || []) {
        if (it.kind !== 'waypoint') continue;
        if (Math.hypot(it.x - mx, it.z - mz) < 9) {
          if (state.world.waypoints.includes(it.id)) {
            this.game.teleport(it.x, it.z, it.chapter);
            this.closePanel();
            this.toast(`已传送至 ${CHAPTER_BY_ID[it.chapter]?.name || '回响原野'}`);
          } else this.toast('锚点未解锁 · 先走近按 F', 'warn');
          return;
        }
      }
    });
  }

  renderGacha() {
    this.el.panelTabs.innerHTML = '';
    const info = pityInfo('limited');
    const p5 = (info.fiveOdds * 100).toFixed(2);
    this.el.panelBody.innerHTML = `
      <div class="gacha-banner">
        <h3>${BANNERS.limited.name}</h3>
        <p>${BANNERS.limited.subtitle} · 限定池 50/50，歪了下次必中</p>
        <div class="pity-row">
          <span>五星概率 <b>${p5}%</b></span><span>距离软保底 <b>${info.untilSoft}</b></span>
          <span>距离硬保底 <b>${info.untilHard}</b></span><span>四星保底 <b>${Math.max(0, GACHA.fourPity - info.four)}</b></span>
          <span>大保底 <b>${info.guaranteed ? '是' : '否'}</b></span>
        </div>
        <div class="wish-actions">
          <button class="gold-btn" id="wish1" ${state.player.primogems < GACHA.cost ? 'disabled' : ''}>祈愿 ×1 · ${GACHA.cost}</button>
          <button class="gold-btn" id="wish10" ${state.player.primogems < GACHA.cost10 ? 'disabled' : ''}>祈愿 ×10 · ${GACHA.cost10}</button>
          <span style="align-self:center;color:var(--muted);font-size:11px">持有 ${fmtCompact(state.player.primogems)} 原石</span>
        </div>
      </div>
      <div style="font-size:11px;color:var(--muted);line-height:1.8">基础概率 0.6%；第 74 抽起每抽 +6.2%；90 抽必出五星。四星 5.1%，10 抽必出。限定池 50% 概率为 UP 角色，未中则下次必中。重复角色转化为命座（最高 C6）。</div>
      <div class="wish-results" id="wish-results">${this.gachaResults.map((r, i) => `<div class="wish-card r${r.rarity}" style="animation-delay:${i * 40}ms"><div class="star">${'★'.repeat(r.rarity)}</div><div class="nm">${r.name}</div><div class="el">${r.kind === 'char' ? (r.isNew ? '新角色' : `命座 C${r.con}`) : '武器'} ${ELEMENTS[r.elem]?.name || ''}</div></div>`).join('')}</div>`;
    $('wish1')?.addEventListener('click', () => this.doWish(1));
    $('wish10')?.addEventListener('click', () => this.doWish(10));
    this.game.audio?.play('uiHover', { volume: 0.2 });
  }
  doWish(n) {
    const r = pull('limited', n);
    if (!r.ok) { this.toast(r.error, 'warn'); return; }
    this.gachaResults = r.results;
    this.game.audio?.play('wish', { volume: 0.7 });
    this.toast(n === 10 ? '十连祈愿完成' : '祈愿完成', 'ok');
    this.renderGacha();
    this.buildParty(true);
  }

  renderMenu() {
    const s = state.settings;
    this.el.panelBody.innerHTML = `
      <div class="settings-actions">
        <button class="btn gold" id="set-continue">继续游戏</button>
        <button class="btn" id="set-tutorial">新手教学模式</button>
        <button class="btn" id="set-recreate">重新创建角色</button>
        <button class="btn danger" id="set-reset">重置游戏进度</button>
      </div>
      <div class="account-box">
        <div class="acc-head"><h3>账号与云存档</h3><span id="acc-status">${esc(account.statusText())}</span></div>
        <div class="acc-hint">本地账号完全离线；Google 登录后存档写入你的 Drive 隐藏应用文件夹，可在别的设备登录同一账号继续。</div>
        <div class="acc-row">
          <input id="acc-name" placeholder="本地账号名" maxlength="20" autocomplete="off">
          <input id="acc-pin" placeholder="4–8 位 PIN" type="password" inputmode="numeric" maxlength="8" autocomplete="off">
          <button class="btn" id="acc-create">创建</button>
          <button class="btn" id="acc-login">登录</button>
        </div>
        <div class="acc-row">
          <button class="btn" id="acc-google">Google 登录 / 绑定 Drive</button>
          <button class="btn" id="acc-sync">立即同步</button>
          <button class="btn danger" id="acc-logout">退出账号</button>
        </div>
        <div class="acc-row">
          <input id="acc-client" placeholder="Google OAuth Client ID（可选）" value="${esc(account.clientId || '')}">
          <button class="btn" id="acc-save-client">保存 Client ID</button>
        </div>
      </div>
      <div class="settings-row"><label>画质</label><select id="set-quality">${['auto', 'high', 'medium', 'low'].map(q => `<option value="${q}" ${s.quality === q ? 'selected' : ''}>${({ auto: '自动', high: '高', medium: '中', low: '低' })[q]}</option>`).join('')}</select></div>
      <div class="settings-row"><label>视图</label><select id="set-view"><option value="3d" ${s.view === '3d' ? 'selected' : ''}>3D 第三人称</option><option value="2d" ${s.view === '2d' ? 'selected' : ''}>2D 战术视图</option></select></div>
      <div class="settings-row"><label>主音量</label><input type="range" id="set-vol" min="0" max="100" value="${Math.round((s.volume ?? 0.7) * 100)}"></div>
      <div class="settings-row"><label>音乐</label><input type="range" id="set-music" min="0" max="100" value="${Math.round((s.music ?? 0.5) * 100)}"></div>
      <div class="settings-row"><label>鼠标灵敏度</label><input type="range" id="set-sens" min="30" max="250" value="${Math.round((s.sensitivity || 1) * 100)}"></div>
      <div class="settings-row"><label>显示 FPS</label><input type="checkbox" id="set-fps" ${s.showFps ? 'checked' : ''}></div>
      <div class="settings-row"><label>存档</label><div style="display:flex;gap:8px"><button class="btn" id="save-export">导出 JSON</button><button class="btn" id="save-copy">复制</button><button class="btn danger" id="save-reset">重置存档</button></div></div>
      <textarea class="save-area" id="save-text" placeholder="存档 JSON 会显示在这里；粘贴 JSON 后点导入">${esc(exportSave())}</textarea>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn" id="save-import">导入</button><span style="font-size:10px;color:var(--muted);align-self:center">导入后自动刷新；存档版本 v${state.v}，支持旧档迁移。</span></div>
      <div class="row" style="margin-top:16px"><span class="lbl">本地排行榜</span><span style="font-size:10px;color:var(--gold)">仅本机</span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0 4px">
        ${CHAPTERS.map(c => { const t = state.records?.fastest?.[c.id]; return `<div class="stat"><div class="k">${c.name} · 最快</div><div class="v" style="font-size:14px">${t ? t.toFixed(1) + 's' : '—'}</div></div>`; }).join('')}
        <div class="stat"><div class="k">最高单次伤害</div><div class="v" style="font-size:14px">${fmt(state.records?.maxDamage || 0)}</div></div>
        <div class="stat"><div class="k">累计击杀 / Boss</div><div class="v" style="font-size:14px">${state.stats.kills} / ${state.stats.bosses}</div></div>
        <div class="stat"><div class="k">累计伤害</div><div class="v" style="font-size:14px">${fmtCompact(state.stats.damage || 0)}</div></div>
        <div class="stat"><div class="k">祈愿次数</div><div class="v" style="font-size:14px">${state.stats.wishes}</div></div>
      </div>
      ${this.coopOk ? '<div class="row" style="margin-top:16px"><span class="lbl">联机</span><button class="btn" id="to-coop">打开房间码联机</button></div>' : ''}
      <div class="row"><span class="lbl">返回标题</span><button class="btn" id="to-title">返回</button></div>
      <div style="margin-top:14px;font-size:10px;color:#6a625a;line-height:1.8">Aetheria Echo v${APP_VERSION} · 本地存档仅保存在此浏览器；导出的 JSON 不含任何账号信息。联机使用公共 MQTT 信令 + WebRTC 直连，房间码即房间标识，不经过游戏服务器。</div>`;
    $('set-quality').addEventListener('change', e => { state.settings.quality = e.target.value; this.game.setQuality(e.target.value); });
    $('set-view').addEventListener('change', e => this.game.setView(e.target.value));
    $('set-vol').addEventListener('input', e => { state.settings.volume = +e.target.value / 100; this.game.audio?.setVolume?.('master', state.settings.volume); });
    $('set-music').addEventListener('input', e => { state.settings.music = +e.target.value / 100; this.game.audio?.setVolume?.('music', state.settings.music); });
    $('set-sens').addEventListener('input', e => { state.settings.sensitivity = +e.target.value / 100; this.game.view.cameraRig.sens = state.settings.sensitivity; });
    $('set-fps').addEventListener('change', e => { state.settings.showFps = e.target.checked; });
    $('save-export').addEventListener('click', () => { $('save-text').value = exportSave(); this.toast('已生成存档 JSON'); });
    $('save-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('save-text').value); this.toast('已复制到剪贴板'); } catch { this.toast('复制失败，请手动选中', 'warn'); }
    });
    $('save-import').addEventListener('click', () => {
      const r = importSave($('save-text').value);
      if (!r.ok) { this.toast('导入失败：' + r.error, 'warn'); return; }
      this.toast('导入成功，正在刷新');
      setTimeout(() => location.reload(), 500);
    });
    $('save-reset').addEventListener('click', () => {
      if (!confirm('确定重置所有存档？此操作不可撤销。')) return;
      resetSave(); location.reload();
    });
    $('to-coop')?.addEventListener('click', () => this.openPanel('coop'));
    $('to-title').addEventListener('click', () => { this.closePanel(); this.game.toTitle(); this.showTitle(); });
    $('set-continue').addEventListener('click', () => {
      this.closePanel();
      if (!state.player.created) { this.game.openCreate(); return; }
      if (!this.game.started) { this.hideTitle(); this.game.start('continue'); }
    });
    $('set-tutorial').addEventListener('click', () => { this.closePanel(); this.game.startTutorial(); });
    $('set-recreate').addEventListener('click', () => { this.closePanel(); this.game.openCreate(); });
    $('set-reset').addEventListener('click', () => {
      if (!confirm('重置所有进度、角色与祈愿记录？此操作不可撤销。')) return;
      resetSave(); location.reload();
    });
    $('acc-create')?.addEventListener('click', async () => {
      const r = await account.createLocal($('acc-name').value, $('acc-pin').value);
      if (!r.ok) this.toast(r.error, 'warn'); else { this.toast('本地账号已创建：' + r.name, 'ok'); this.renderMenu(); }
    });
    $('acc-login')?.addEventListener('click', async () => {
      const r = await account.loginLocal($('acc-name').value, $('acc-pin').value);
      if (!r.ok) { this.toast(r.error, 'warn'); return; }
      this.toast('已载入账号存档，正在刷新'); setTimeout(() => location.reload(), 450);
    });
    $('acc-google')?.addEventListener('click', async () => {
      this.toast('正在打开 Google 登录…');
      const r = await account.googleSignIn();
      if (!r.ok) { this.toast(r.error, 'warn'); return; }
      this.toast(r.imported ? '已从 Google Drive 恢复进度' : '已绑定 Google，当前进度已上传');
      if (r.imported) setTimeout(() => location.reload(), 600); else this.renderMenu();
    });
    $('acc-sync')?.addEventListener('click', async () => {
      const r = await account.syncNow();
      if (!r.ok) { this.toast(r.error, 'warn'); return; }
      if (r.imported) { this.toast('云端更新，正在恢复'); setTimeout(() => location.reload(), 500); }
      else this.toast('已同步到 Google Drive', 'ok');
    });
    $('acc-logout')?.addEventListener('click', () => { account.logout(); this.toast('已退出账号'); this.renderMenu(); });
    $('acc-save-client')?.addEventListener('click', () => {
      account.setClientId($('acc-client').value);
      this.toast('Client ID 已保存', 'ok');
    });
  }

  renderCoop() {
    const supported = net.supported;
    const st = net.status;
    const code = net.room || this.coopCode || '';
    this.el.panelBody.innerHTML = `
      <div class="coop-box">
        <h3>房间码 co-op · 2 人</h3>
        <div class="coop-status">
          ${supported ? '创建房间后把 4 位房间码发给朋友；两人会通过 WebRTC 直连，一起打同一只 Boss。公共 MQTT 只负责交换连接信息。' : '当前浏览器不支持 WebRTC，联机入口已隐藏。单机模式不受影响。'}
        </div>
        ${supported ? `
        <div style="display:flex;gap:8px;margin:12px 0;flex-wrap:wrap">
          <input id="coop-code" maxlength="6" placeholder="房间码" value="${esc(code)}" style="background:#0a1018;border:1px solid rgba(143,208,255,.35);color:#bfe8ff;border-radius:5px;padding:8px 12px;font-family:monospace;letter-spacing:.25em;width:150px;text-transform:uppercase">
          <button class="btn" id="coop-host">创建房间</button>
          <button class="btn" id="coop-join">加入房间</button>
          ${st === 'online' || st === 'connecting' ? '<button class="btn danger" id="coop-leave">断开</button>' : ''}
        </div>
        ${code ? `<div class="coop-code" id="coop-show">${esc(code)}</div><div style="text-align:center"><button class="btn" id="coop-copy">复制房间码</button></div>` : ''}
        <div class="coop-status" id="coop-status">状态：${({ off: '未连接', connecting: '连接中…', online: '已连接', error: '连接失败', unsupported: '不支持' })[st] || st}${net.peerName ? ' · 队友：' + esc(net.peerName) : ''}</div>
        ` : ''}
      </div>
      <div style="margin-top:14px;font-size:10px;color:#6a625a;line-height:1.8">信令失败会在 8 秒内自动隐藏联机入口并回到单机，不会白屏。若双方都在严格 NAT 后且无 TURN，直连可能失败。</div>`;
    $('coop-host')?.addEventListener('click', async () => {
      const r = await net.host($('coop-code')?.value || '');
      if (r.ok) { this.coopCode = r.room; this.toast('房间已创建：' + r.room, 'ok'); this.renderCoop(); }
      else { this.toast(r.error, 'warn'); this.setCoopAvailable(false); }
    });
    $('coop-join')?.addEventListener('click', async () => {
      const r = await net.join($('coop-code')?.value || '');
      if (r.ok) { this.coopCode = r.room; this.toast('正在加入房间…'); this.renderCoop(); }
      else { this.toast(r.error, 'warn'); this.setCoopAvailable(false); }
    });
    $('coop-leave')?.addEventListener('click', () => { net.close(); this.renderCoop(); });
    $('coop-copy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(code); this.toast('房间码已复制'); } catch {} });
  }

  onNetStatus(p) {
    if (p.status === 'online') { this.toast('联机已连接 · 队友进入世界', 'ok'); this.game.audio?.play('levelup', { volume: 0.5 }); }
    if (p.status === 'error') { this.toast(p.error || '联机不可用，已回到单机', 'warn'); this.setCoopAvailable(false); }
    if (p.status === 'off' && p.error) this.toast(p.error, 'warn');
    if (this.panelOpen && this.panelName === 'coop') this.renderCoop();
  }

  showBoss(p) {
    this.el.bossBar.classList.remove('hidden');
    this.el.bossName.textContent = p.name;
    this.el.bossFill.style.width = '100%';
  }
  showBossLine(p) {
    if (!p || !p.text) return;
    this.el.bossLineText.textContent = p.text;
    this.el.bossLine.classList.remove('hidden');
    this.el.bossLine.classList.add('on');
    clearTimeout(this._bossLineT);
    clearTimeout(this._bossLineHideT);
    this._bossLineHideT = setTimeout(() => this.el.bossLine.classList.add('hidden'), 500);
    this._bossLineT = setTimeout(() => { this.el.bossLine.classList.remove('on'); this._bossLineHideT = setTimeout(() => this.el.bossLine.classList.add('hidden'), 500); }, 4200);
  }
  hideBoss() { this.el.bossBar.classList.add('hidden'); }

  // ── 键盘：对话 / Esc ───────────────────────────────────
  bindKeys() {
    window.addEventListener('keydown', e => {
      if (this.dialogOpen && ['Space', 'Enter', 'KeyF'].includes(e.code)) {
        e.preventDefault(); this.advanceDialog(); return;
      }
      if (e.code === 'Escape') {
        if (this.panelOpen) { this.closePanel(); e.preventDefault(); }
        else if (this.dialogOpen) { this.advanceDialog(); e.preventDefault(); }
      }
    });
  }

  // ── 移动端 ─────────────────────────────────────────────
  setMobile(on) {
    this.isMobile = on;
    document.body.classList.toggle('mobile', on);
    this.el.mobile.classList.toggle('hidden', !on || this.titleVisible);
    this.checkOrientation();
  }
  checkOrientation() {
    const portrait = this.isMobile && window.innerHeight > window.innerWidth * 1.02;
    this.portrait = portrait;
    document.body.classList.toggle('portrait', portrait);
    this.el.rotate.style.display = portrait ? 'flex' : 'none';
  }

  bindMobile() {
    const joyZone = $('joy-zone'), base = $('joy-base'), stick = $('joy-stick');
    const radius = () => Math.min(64, window.innerHeight * 0.15);
    const setJoy = (e) => {
      const dx = e.clientX - this.joy.baseX, dy = e.clientY - this.joy.baseY;
      const raw = Math.hypot(dx, dy);
      const max = radius();
      const dead = 0.12;
      const len = Math.min(1, raw / max);
      const nx = raw > 0 ? dx / raw : 0, ny = raw > 0 ? dy / raw : 0;
      const out = len < dead ? 0 : (len - dead) / (1 - dead);
      const curve = Math.pow(out, 1.25);
      this.mobile.moveX = nx * curve;
      this.mobile.moveY = ny * curve;
      const sprint = raw > max * 1.35;
      this.mobile.sprint = sprint;
      base.classList.toggle('sprint', sprint);
      const vis = Math.min(max, raw);
      stick.style.transform = `translate(${nx * vis}px,${ny * vis}px)`;
    };
    joyZone.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      this.joy.id = e.pointerId;
      this.joy.baseX = e.clientX; this.joy.baseY = e.clientY;
      base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px';
      base.classList.add('on');
      const now = performance.now();
      if (now - this.joy.lastTap < 320) { this.mobile.sprintBurst = 1.4; this.toast('疾跑', ''); }
      this.joy.lastTap = now;
      joyZone.setPointerCapture?.(e.pointerId);
      setJoy(e);
    });
    joyZone.addEventListener('pointermove', e => { if (e.pointerId === this.joy.id) { e.preventDefault(); setJoy(e); } });
    const endJoy = e => {
      if (e.pointerId !== this.joy.id) return;
      this.joy.id = null;
      this.mobile.moveX = 0; this.mobile.moveY = 0; this.mobile.sprint = false;
      base.classList.remove('on', 'sprint');
      stick.style.transform = 'translate(0,0)';
    };
    joyZone.addEventListener('pointerup', endJoy);
    joyZone.addEventListener('pointercancel', endJoy);
    joyZone.addEventListener('lostpointercapture', endJoy);

    const look = $('look-zone');
    look.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      this.look.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.look.pointers.size === 1) { this.look.id = e.pointerId; this.look.x = e.clientX; this.look.y = e.clientY; }
      else if (this.look.pointers.size === 2) {
        const pts = [...this.look.pointers.values()];
        this.look.pinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
      look.setPointerCapture?.(e.pointerId);
    });
    look.addEventListener('pointermove', e => {
      if (!this.look.pointers.has(e.pointerId)) return;
      e.preventDefault();
      const prev = this.look.pointers.get(e.pointerId);
      this.look.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.look.pointers.size === 2) {
        const pts = [...this.look.pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.mobile.zoom += (d - this.look.pinch) * 0.02;
        this.look.pinch = d;
        return;
      }
      if (e.pointerId === this.look.id) {
        this.mobile.lookX += e.clientX - prev.x;
        this.mobile.lookY += e.clientY - prev.y;
      }
    });
    const endLook = e => {
      this.look.pointers.delete(e.pointerId);
      if (this.look.id === e.pointerId) this.look.id = null;
    };
    look.addEventListener('pointerup', endLook);
    look.addEventListener('pointercancel', endLook);

    // 按钮
    const attack = $('btn-attack');
    if (attack) {
      let timer = 0;
      attack.addEventListener('pointerdown', e => {
        e.preventDefault();
        this.mobile.attackHeld = true;
        this.vibrate();
        timer = setTimeout(() => { if (this.mobile.attackHeld) { this.mobile.heavyHeld = true; this.vibrate(); } }, 350);
      });
      const up = e => {
        e.preventDefault();
        clearTimeout(timer);
        const wasHeavy = this.mobile.heavyHeld;
        this.mobile.attackHeld = false;
        this.mobile.heavyHeld = false;
        if (!wasHeavy) this.mobile.attack = true;
      };
      attack.addEventListener('pointerup', up);
      attack.addEventListener('pointercancel', up);
    }
    this.bindAim($('btn-skill'), 'skill');
    this.bindAim($('btn-burst'), 'burst');
    this.bindTap($('btn-dodge'), 'dodge');
    this.bindTap($('btn-jump'), 'jump');
    this.bindTap($('btn-interact'), 'interact');
    // 取消区
    const cz = document.createElement('div');
    cz.id = 'cancel-zone'; cz.textContent = '取消';
    $('mobile')?.appendChild(cz);
  }
  vibrate() { try { navigator.vibrate?.(10); } catch {} }
  bindTap(el, key) {
    if (!el) return;
    el.addEventListener('pointerdown', e => { e.preventDefault(); this.mobile[key] = true; this.vibrate(); });
    el.addEventListener('pointerup', e => e.preventDefault());
  }
  bindAim(el, key) {
    if (!el) return;
    const line = $('aim-line'), zone = $('cancel-zone');
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.aim.id = e.pointerId; this.aim.startX = e.clientX; this.aim.startY = e.clientY;
      this.aim.action = key; this.aim.angle = null; this.aim.canceled = false;
      line.style.left = e.clientX + 'px'; line.style.top = e.clientY + 'px';
      this.vibrate();
    });
    el.addEventListener('pointermove', e => {
      if (e.pointerId !== this.aim.id) return;
      const dx = e.clientX - this.aim.startX, dy = e.clientY - this.aim.startY;
      const len = Math.hypot(dx, dy);
      const cancel = e.clientX < window.innerWidth * 0.42 && dy > 80;
      this.aim.canceled = cancel;
      if (len > 12 && !cancel) {
        const yaw = this.game.view?.cameraRig?.yaw || 0;
        this.aim.angle = yaw + Math.atan2(dx, -dy);
        const rad = Math.atan2(dy, dx);
        line.style.width = Math.min(len, 180) + 'px';
        line.style.transform = `rotate(${rad}rad)`;
        line.classList.add('on');
      } else line.classList.remove('on');
      zone?.classList.toggle('on', cancel);
    });
    const up = e => {
      if (e.pointerId !== this.aim.id) return;
      e.preventDefault();
      line.classList.remove('on');
      zone?.classList.remove('on');
      if (!this.aim.canceled) {
        this.mobile[key] = true;
        this.mobile.aim = this.aim.angle;
      }
      this.aim.id = null;
      this.aim.angle = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
}

export { itemName };
