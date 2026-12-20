// Aetheria Echo — 战斗核心（纯逻辑：不 import three / DOM）
import {
  CHAR_BY_ID, ENEMY_BY_ID, REACTIONS, BOSS_BY_CHAPTER, CHAPTER_BY_ID, BOSS_LORE,
} from './data.js';
import {
  state, charStats, addCharacterExp, activeCharId, switchActive, partyIds,
  questEvent, defeatBoss, save,
} from './state.js';
import { heightAt, WATER_LEVEL, clampWorld } from './terrain.js';
import { bus, clamp, damp, dampAngle, dist2, rand, TAU } from './util.js';

const REACTION_PAIRS = {
  'hydro|pyro': 'vaporize',
  'cryo|pyro': 'melt',
  'electro|pyro': 'overload',
  'cryo|electro': 'superconduct',
  'electro|hydro': 'electrocharged',
  'dendro|hydro': 'bloom',
  'dendro|electro': 'aggravate',
  'dendro|pyro': 'burning',
};
const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const TAGS = e => e.def.tags || [];

export class Combat {
  constructor({ world, view, audio, net } = {}) {
    this.world = world; this.view = view; this.audio = audio; this.net = net;
    this.enemies = []; this.projectiles = []; this.zones = [];
    this.nextId = 1;
    this.time = 0; this.hitstop = 0; this.lockTarget = null; this.lockUntil = 0;
    this.switchCd = 0; this.lastAttackStart = -9; this.comboIndex = 0; this.queued = false;
    this.boss = null; this.chapter = 1; this.spawnPoint = { x: 0, z: 6 };
    this.energyById = {}; this.hpById = {}; this.godMode = false;
    this.statsCache = {};
    this.player = this.makePlayer(activeCharId());
    this.emit = (name, payload) => bus.emit(name, payload);
  }

  makePlayer(charId) {
    const st = this.stats(charId);
    const maxHP = st.maxHP;
    const hp = this.hpById[charId] ?? maxHP;
    const burstCost = Math.max(30, CHAR_BY_ID[charId].burst.cost - st.burstCostDown);
    return {
      charId, stats: st, maxHP, hp: Math.min(hp, maxHP), x: 0, y: heightAt(0, 6), z: 6, rot: Math.PI,
      vy: 0, grounded: true, gliding: false, speed: 0, stamina: 100, staminaMax: 100,
      energy: this.energyById[charId] ?? burstCost * 0.4, energyMax: burstCost,
      shield: 0, iframe: 0, hurtT: 0, dead: false, deadT: 0,
      attackT: 0, attackDur: 0, attackHit: 0, attackDone: false, attackKind: '',
      sprinting: false, dodgeT: 0, dodgeCd: 0, state: 'idle',
      skillCd: 0, skillCdMax: 0, burstT: 0, burstField: null,
      chargeT: 0, hitFlash: 0, moving: 0,
    };
  }

  stats(charId) {
    if (!this.statsCache[charId]) this.statsCache[charId] = charStats(charId);
    return this.statsCache[charId];
  }
  invalidateStats() {
    this.statsCache = {};
    const p = this.player;
    const st = this.stats(p.charId);
    p.stats = st;
    p.maxHP = st.maxHP;
    p.hp = Math.min(p.hp, p.maxHP);
    p.energyMax = Math.max(30, CHAR_BY_ID[p.charId].burst.cost - st.burstCostDown);
    p.energy = Math.min(p.energy, p.energyMax);
  }

  setPos(x, z) {
    const p = this.player;
    p.x = x; p.z = z; p.y = heightAt(x, z);
    p.vy = 0; p.grounded = true; p.gliding = false;
    p.dead = false; p.deadT = 0;
    if (p.hp <= 0) p.hp = p.maxHP * 0.6;
    this.spawnPoint = { x, z };
  }

  setChapter(ch) {
    this.chapter = ch;
    const c = CHAPTER_BY_ID[ch];
    if (c) this.spawnPoint = { x: c.waypoint.x, z: c.waypoint.z };
  }

  // ── 帧更新 ─────────────────────────────────────────────
  update(dt, input = {}) {
    if (this.hitstop > 0) { this.hitstop -= dt; dt = 0; }
    this.time += dt;
    const p = this.player;
    this.switchCd = Math.max(0, this.switchCd - dt);
    p.iframe = Math.max(0, p.iframe - dt);
    p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    p.skillCd = Math.max(0, p.skillCd - dt);
    p.hurtT = Math.max(0, p.hurtT - dt);
    p.burstT = Math.max(0, p.burstT - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.dodgeT = Math.max(0, p.dodgeT - dt);
    if (this.lockUntil && this.time > this.lockUntil) this.lockTarget = null;

    if (p.dead) {
      this.updateDeath(dt);
      this.updateEnemies(dt);
      this.updateProjectiles(dt);
      this.updateZones(dt);
      return;
    }
    if (input.lockOn) this.toggleLock();
    if (input.switch != null) this.switchTo(input.switch);

    this.updateStamina(dt, input);
    this.updateMovement(dt, input);
    this.updateAttack(dt, input);
    if (input.skill) this.castSkill(input.aim);
    if (input.burst) this.castBurst();
    if (input.dodge) this.dodge(input);
    this.updateEnergy(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateZones(dt);
    this.updatePlayerState(dt);
  }

  updateStamina(dt, input) {
    const p = this.player;
    p.sprinting = !!input.sprint && p.moving > 0.15 && p.grounded && !p.gliding && p.stamina > 1;
    const drain = p.sprinting ? 17 : (p.gliding ? 5.5 : 0);
    if (drain) p.stamina = Math.max(0, p.stamina - drain * dt);
    else p.stamina = Math.min(p.staminaMax, p.stamina + (p.hurtT > 0 ? 8 : 23) * dt);
  }

  updateMovement(dt, input) {
    const p = this.player;
    let mx = input.moveX || 0, mz = input.moveZ || 0;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    p.moving = Math.min(1, len);
    const inWater = heightAt(p.x, p.z) < WATER_LEVEL;
    let speed = 5.2 * (inWater ? 0.62 : 1);
    if (p.sprinting) speed = 8.06 * (inWater ? 0.6 : 1);
    if (p.gliding) speed = 7.2;
    if (p.attackT > 0) speed *= 0.35;
    if (p.hurtT > 0) speed *= 0.4;
    p.speed = damp(p.speed, Math.hypot(mx * speed, mz * speed), 18, dt);
    p.x += mx * speed * dt;
    p.z += mz * speed * dt;
    const [cx, cz] = clampWorld(p.x, p.z);
    p.x = cx; p.z = cz;
    this.resolvePillars();
    if (len > 0.08 && p.attackT <= 0) p.rot = dampAngle(p.rot, Math.atan2(mx, mz), 14, dt);
    const ground = heightAt(p.x, p.z);
    if (!p.grounded || p.vy > 0) {
      p.vy -= 22 * dt;
      if (p.gliding && p.vy < -2.2) p.vy = -2.2;
      p.y += p.vy * dt;
      if (p.y <= ground) {
        if (p.gliding) this.emit('vfx', { kind: 'land', x: p.x, y: ground, z: p.z, color: '#cfe8ff' });
        p.y = ground; p.vy = 0;
        if (!p.grounded) { p.grounded = true; p.gliding = false; this.audio?.play('land', { volume: 0.3 }); }
      } else {
        p.grounded = false;
      }
    } else {
      p.y = damp(p.y, ground, 30, dt);
    }
    if (input.jump) {
      if (p.grounded) {
        p.vy = 7.4; p.grounded = false; p.stamina = Math.max(0, p.stamina - 5);
        this.audio?.play('jump', { volume: 0.3 });
      } else if (!p.gliding && p.vy < 3) {
        p.gliding = true; p.vy = Math.max(p.vy, -1.5);
        this.emit('vfx', { kind: 'glide', x: p.x, y: p.y, z: p.z, color: '#bfe8ff' });
      } else if (p.gliding) {
        p.gliding = false;
      }
    }
    if (ground - p.y > 1.4 && p.grounded) {
      p.x -= mx * speed * dt; p.z -= mz * speed * dt;
    }
  }

  resolvePillars() {
    const p = this.player;
    for (const o of this.world?.pillars || []) {
      const dx = p.x - o.x, dz = p.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = (o.r || 1) + 0.42;
      if (d < min && d > 0.0001) { p.x = o.x + dx / d * min; p.z = o.z + dz / d * min; }
    }
  }

  updateAttack(dt, input) {
    const p = this.player;
    p.attackT = Math.max(0, p.attackT - dt);
    if (input.heavyHeld && p.attackT <= 0 && p.grounded) {
      p.chargeT += dt;
    } else if (!input.heavyHeld && p.chargeT > 0) {
      if (p.chargeT >= 0.35) this.startAttack('heavy');
      p.chargeT = 0;
    }
    if (input.attack) {
      if (p.attackT > 0) this.queued = true;
      else this.startAttack('normal');
    }
    if (p.attackT > 0 && !p.attackDone) {
      const elapsed = p.attackDur - p.attackT;
      if (elapsed >= p.attackHit) { p.attackDone = true; this.resolveAttack(); }
    }
    if (p.attackT <= 0 && this.queued) {
      this.queued = false;
      this.startAttack('normal');
    }
    if (input.autoAim !== false && (input.attack || input.skill || p.attackT > 0)) {
      const t = this.findTarget(CHAR_BY_ID[p.charId].weapon === 'bow' ? 16 : 8.5);
      if (t) {
        p.rot = dampAngle(p.rot, Math.atan2(t.x - p.x, t.z - p.z), 18, dt);
        if (p.attackT <= 0 && !this.lockTarget) this.lockTarget = t;
      }
    }
  }

  startAttack(kind) {
    const p = this.player;
    if (p.dead) return;
    if (kind === 'heavy') {
      p.attackKind = 'heavy'; p.attackT = 0.86; p.attackDur = 0.86; p.attackHit = 0.46;
      p.attackDone = false; p.chargeT = 0;
    } else {
      const gap = this.time - this.lastAttackStart;
      this.comboIndex = gap > 0.78 ? 0 : (this.comboIndex + 1) % 3;
      p.attackKind = 'normal'; p.attackT = 0.46; p.attackDur = 0.46;
      p.attackHit = 0.17 + this.comboIndex * 0.02; p.attackDone = false;
    }
    this.lastAttackStart = this.time;
    this.audio?.play(kind === 'heavy' ? 'swordHeavy' : 'sword', { volume: 0.55 });
    this.emit('player:attack', { kind, combo: this.comboIndex, charId: p.charId });
  }

  resolveAttack() {
    const p = this.player;
    const c = CHAR_BY_ID[p.charId];
    const st = p.stats;
    const heavy = p.attackKind === 'heavy';
    const base = heavy ? 2.2 : ([1.2, 1.38, 1.62][this.comboIndex] || 1.2);
    const mult = base * st.talentMul.normal;
    const elem = c.elem;
    if (c.weapon === 'bow' || c.weapon === 'catalyst') {
      const range = c.weapon === 'bow' ? 18 : 10;
      const target = this.findTarget(range);
      const dir = target ? Math.atan2(target.x - p.x, target.z - p.z) : p.rot;
      p.rot = dir;
      this.spawnProjectile({
        x: p.x + Math.sin(dir) * 0.5, y: p.y + 1.2, z: p.z + Math.cos(dir) * 0.5,
        vx: Math.sin(dir) * (c.weapon === 'bow' ? 26 : 18), vz: Math.cos(dir) * (c.weapon === 'bow' ? 26 : 18),
        dmg: st.atk * mult, elem, from: 'player', radius: c.weapon === 'bow' ? 0.6 : 1.2,
      });
      this.audio?.play('arrow', { volume: 0.4 });
      this.emit('vfx', { kind: 'slash', x: p.x, y: p.y + 1.1, z: p.z, color: c.accent, dir });
      return;
    }
    const range = c.weapon === 'claymore' ? 3.0 : c.weapon === 'polearm' ? 3.1 : 2.5;
    const targets = this.enemiesInCone(p.x, p.z, p.rot, range, Math.PI * 0.62, 6);
    if (!targets.length) {
      this.emit('vfx', { kind: 'slash', x: p.x + Math.sin(p.rot) * 1.2, y: p.y + 1.1, z: p.z + Math.cos(p.rot) * 1.2, color: c.accent, dir: p.rot });
    }
    for (const e of targets) {
      this.damage(e, { atk: st.atk, mult, elem, source: 'player', heavy });
      if (heavy) this.knockback(e, p.rot, 4);
    }
    this.emit('vfx', { kind: heavy ? 'slashHeavy' : 'slash', x: p.x + Math.sin(p.rot) * 1.2, y: p.y + 1.1, z: p.z + Math.cos(p.rot) * 1.2, color: c.accent, dir: p.rot });
    this.hitstop = Math.max(this.hitstop, heavy ? 0.09 : 0.065);
  }

  castSkill(aim) {
    const p = this.player;
    if (p.dead || p.skillCd > 0) return false;
    const c = CHAR_BY_ID[p.charId];
    const st = p.stats;
    const sk = c.skill;
    p.skillCd = sk.cd * (1 - st.cdReduction);
    p.skillCdMax = p.skillCd;
    const dir = aim != null ? aim : p.rot;
    p.rot = dir;
    const mult = sk.mult * st.talentMul.skill;
    if (sk.type === 'shot') {
      this.spawnProjectile({
        x: p.x, y: p.y + 1.2, z: p.z,
        vx: Math.sin(dir) * 24, vz: Math.cos(dir) * 24,
        dmg: st.atk * mult, elem: c.elem, from: 'player', radius: 1.5, pierce: 3,
      });
    } else if (sk.type === 'dash') {
      p.x += Math.sin(dir) * 3.2; p.z += Math.cos(dir) * 3.2;
      const [cx, cz] = clampWorld(p.x, p.z); p.x = cx; p.z = cz; this.resolvePillars();
      for (const e of this.enemiesInRadius(p.x, p.z, 3.4)) this.damage(e, { atk: st.atk, mult, elem: c.elem, source: 'player', poise: 14 });
    } else {
      for (const e of this.enemiesInRadius(p.x, p.z, sk.radius)) this.damage(e, { atk: st.atk, mult, elem: c.elem, source: 'player', poise: 14 });
    }
    if (sk.heal) this.healPlayer(st.atk * sk.heal * 3 + p.maxHP * sk.heal * 0.35);
    if (sk.shield) this.addShield(st.atk * sk.shield * 2.2 + p.maxHP * 0.12);
    else if (c.elem === 'geo') this.addShield(st.atk * 0.12);
    this.gainEnergy(sk.gain || 15);
    this.audio?.play('cast', { volume: 0.6 });
    this.emit('vfx', { kind: 'skill', x: p.x, y: p.y + 0.6, z: p.z, color: c.accent, radius: sk.radius || 3 });
    this.emit('skill', { charId: p.charId, elem: c.elem });
    this.hitstop = Math.max(this.hitstop, 0.05);
    return true;
  }

  castBurst() {
    const p = this.player;
    if (p.dead || p.energy < p.energyMax || p.burstT > 0) return false;
    const c = CHAR_BY_ID[p.charId];
    const st = p.stats;
    const b = c.burst;
    p.energy = 0; p.burstT = 1.0;
    const mult = b.mult * st.talentMul.burst;
    if (b.type === 'heal') {
      this.healPlayer(p.maxHP * (b.heal || 0.3) + st.atk);
      for (const e of this.enemiesInRadius(p.x, p.z, b.radius)) this.damage(e, { atk: st.atk, mult, elem: c.elem, source: 'player', burst: true });
    } else if (b.type === 'field') {
      this.addZone({ x: p.x, z: p.z, r: b.radius, dur: b.dur || 5, dps: st.atk * mult * 0.34, elem: c.elem, from: 'player', tick: b.tick || 0.9 });
      for (const e of this.enemiesInRadius(p.x, p.z, b.radius)) this.damage(e, { atk: st.atk, mult: mult * 0.5, elem: c.elem, source: 'player', burst: true });
    } else if (b.type === 'multi') {
      const hits = b.hits || 4;
      for (let i = 0; i < hits; i++) {
        const e = this.findTarget(b.radius);
        if (e) this.damage(e, { atk: st.atk, mult: mult / hits, elem: c.elem, source: 'player', burst: true });
      }
    } else {
      for (const e of this.enemiesInRadius(p.x, p.z, b.radius)) this.damage(e, { atk: st.atk, mult, elem: c.elem, source: 'player', burst: true });
    }
    this.audio?.play('burst', { volume: 0.85 });
    this.emit('vfx', { kind: 'burst', x: p.x, y: p.y + 1.0, z: p.z, color: c.accent, radius: b.radius });
    this.emit('burst', { charId: p.charId, elem: c.elem });
    this.view?.cameraRig?.shake(0.18, 5);
    this.hitstop = Math.max(this.hitstop, 0.1);
    return true;
  }

  dodge(input) {
    const p = this.player;
    if (p.dodgeCd > 0 || p.stamina < 18) return false;
    p.stamina -= 18;
    p.iframe = 0.35; p.dodgeCd = 0.55; p.dodgeT = 0.28;
    const dir = (input.moveX || input.moveZ) ? Math.atan2(input.moveX, input.moveZ) : p.rot;
    p.x += Math.sin(dir) * 2.4; p.z += Math.cos(dir) * 2.4;
    const [cx, cz] = clampWorld(p.x, p.z); p.x = cx; p.z = cz; this.resolvePillars();
    this.audio?.play('glide', { volume: 0.35 });
    this.emit('vfx', { kind: 'dodge', x: p.x, y: p.y + 0.8, z: p.z, color: '#dff4ff' });
    return true;
  }

  switchTo(i) {
    if (this.switchCd > 0 || this.player.dead) return;
    const ids = partyIds();
    if (i < 0 || i >= ids.length || i === state.active) return;
    const p = this.player;
    this.hpById[p.charId] = p.hp;
    this.energyById[p.charId] = p.energy;
    if (!switchActive(i)) return;
    const id = ids[i];
    const next = this.makePlayer(id);
    next.x = p.x; next.y = p.y; next.z = p.z; next.rot = p.rot;
    next.shield = p.shield; next.iframe = 0.25;
    this.player = next;
    this.switchCd = 0.35;
    this.lockTarget = null;
    this.emit('char:switch', { from: p.charId, to: id });
    this.emit('vfx', { kind: 'switch', x: next.x, y: next.y + 0.9, z: next.z, color: CHAR_BY_ID[id].accent });
    this.audio?.play('switch', { volume: 0.5 });
  }

  updateEnergy(dt) {
    const p = this.player;
    p.energy = Math.min(p.energyMax, p.energy + dt * 1.3);
  }
  gainEnergy(n) {
    const p = this.player;
    p.energy = Math.min(p.energyMax, p.energy + n * p.stats.energyGain);
  }
  healPlayer(n) {
    const p = this.player;
    const before = p.hp;
    p.hp = Math.min(p.maxHP, p.hp + n);
    if (p.hp > before) this.emit('heal', { x: p.x, y: p.y + 1.8, z: p.z, amount: Math.round(p.hp - before) });
  }
  addShield(n) {
    const p = this.player;
    p.shield = Math.min(p.maxHP * 0.5, p.shield + n);
    this.audio?.play('shield', { volume: 0.4 });
  }

  updatePlayerState(dt) {
    const p = this.player;
    if (!p.grounded) p.state = p.gliding ? 'glide' : (p.vy > 0 ? 'jump' : 'fall');
    else if (p.hurtT > 0) p.state = 'hurt';
    else if (p.attackT > 0) p.state = p.attackKind === 'heavy' ? 'heavy' : 'attack' + (this.comboIndex + 1);
    else if (p.burstT > 0) p.state = 'burst';
    else if (p.skillCdMax - p.skillCd < 0.55 && p.skillCdMax > 0) p.state = 'skill';
    else if (p.dodgeT > 0) p.state = 'dodge';
    else if (p.speed > 6.4) p.state = 'sprint';
    else if (p.moving > 0.1) p.state = 'run';
    else p.state = 'idle';
  }

  updateDeath(dt) {
    const p = this.player;
    p.deadT += dt;
    if (p.deadT > 2.6) {
      const sp = this.spawnPoint;
      p.dead = false; p.deadT = 0;
      p.x = sp.x; p.z = sp.z; p.y = heightAt(sp.x, sp.z);
      p.hp = Math.round(p.maxHP * 0.55); p.energy = 0; p.shield = 0;
      p.iframe = 2.0; p.stamina = 100;
      this.hpById[p.charId] = p.hp;
      state.stats.deaths += 1;
      this.emit('ui:toast', { text: '你在回响中重新聚形', kind: 'warn' });
      save();
    }
  }

  // ── 伤害 / 反应 ────────────────────────────────────────
  damage(target, { atk = 0, mult = 1, elem = 'physical', crit = null, source = 'player', burst = false, heavy = false, poise = 0 } = {}) {
    if (!target || target.dead) return 0;
    const st = source === 'player' ? this.player.stats : null;
    const critRate = st ? st.critRate : 0.05;
    const critDmg = st ? st.critDmg : 1.5;
    const isCrit = crit == null ? Math.random() < critRate : !!crit;
    let dmg = atk * mult;
    if (isCrit) dmg *= critDmg;
    if (st && elem !== 'physical' && elem === CHAR_BY_ID[this.player.charId].elem) dmg *= 1 + st.elemBonus;
    const defense = target.defense || 0;
    let defFactor = 1 - defense / (defense + 600);
    if (target.resShred) defFactor *= 1 + target.resShred;
    dmg *= Math.max(0.15, defFactor);
    if (target.guard) dmg *= target.guard;
    if (target.staggerT > 0) dmg *= 1.35;
    let reaction = null;
    if (elem !== 'physical') reaction = this.applyElement(target, elem);
    if (reaction) {
      const r = REACTIONS[reaction.id];
      dmg *= reaction.mult;
      if (reaction.id === 'overload') {
        for (const e of this.enemiesInRadius(target.x, target.z, 3.5)) {
          if (e !== target) this.rawDamage(e, (r.aoeDmg || 70) * (1 + this.player.stats.atk / 500), 'pyro', false);
        }
      }
      if (reaction.id === 'superconduct') { target.resShred = r.resShred; target.resShredUntil = this.time + r.dur; }
      if (reaction.id === 'electrocharged' || reaction.id === 'burning') {
        target.dot = { elem: reaction.id === 'burning' ? 'pyro' : 'electro', dps: r.dot, until: this.time + r.dur, next: this.time + 0.5 };
      }
      if (reaction.id === 'swirl') {
        const aura = reaction.aura;
        for (const e of this.enemiesInRadius(target.x, target.z, 6).slice(0, 3)) {
          if (e === target) continue;
          this.rawDamage(e, dmg * 0.5, aura, false);
          if (!e.aura) this.applyElement(e, aura);
        }
      }
      if (reaction.id === 'crystallize') this.addShield(this.player.stats.atk * 0.18);
    }
    dmg *= rand(0.95, 1.05);
    dmg = Math.max(1, Math.round(dmg));
    if (reaction) {
      this.emit('reaction', { id: reaction.id, name: REACTIONS[reaction.id].name, x: target.x, y: target.y + 2.2, z: target.z, color: REACTIONS[reaction.id].color });
      this.audio?.play(reaction.id === 'overload' ? 'explosion' : reaction.id === 'burning' ? 'burn' : reaction.id === 'electrocharged' ? 'thunder' : 'cast', { volume: 0.35 });
    }
    this.rawDamage(target, dmg, elem, isCrit, { reaction, burst, heavy, poise: poise || (burst ? 34 : heavy ? 18 : 5) });
    return dmg;
  }

  rawDamage(target, dmg, elem, isCrit, extra = {}) {
    dmg = Math.max(1, Math.round(dmg));
    state.stats.damage = (state.stats.damage || 0) + dmg;
    state.records = state.records || { fastest: {}, maxDamage: 0 };
    state.records.maxDamage = Math.max(state.records.maxDamage || 0, dmg);
    if (target.shield > 0) {
      const absorb = Math.min(target.shield, dmg);
      target.shield -= absorb; dmg -= absorb;
      this.emit('vfx', { kind: 'shieldBreak', x: target.x, y: target.y + 1, z: target.z, color: '#ffd98a' });
      if (dmg <= 0) return;
    }
    target.hp -= dmg;
    target.hitFlash = 0.14;
    this.emit('hit', {
      target: target.id, dmg, crit: isCrit, elem,
      reaction: extra.reaction ? REACTIONS[extra.reaction.id].name : null,
      reactionColor: extra.reaction ? REACTIONS[extra.reaction.id].color : null,
      x: target.x + rand(-0.3, 0.3), y: target.y + (target.boss ? 2.6 : 1.5), z: target.z,
      kind: extra.burst ? 'burst' : extra.heavy ? 'heavy' : 'normal', pop: extra.reaction ? 1.25 : 1,
    });
    this.hitstop = Math.max(this.hitstop, target.boss ? 0.075 : 0.045);
    this.view?.cameraRig?.shake(0.06, 1.6);
    this.audio?.play(isCrit ? 'hitCrit' : 'hit', { volume: 0.3 });
    if (target.boss && target.staggerT <= 0) this.addPoise(target, extra.poise || 3);
    if (target.hp <= 0) this.killEnemy(target);
  }

  applyElement(target, elem) {
    if (!target || elem === 'physical') return null;
    const aura = target.aura;
    if (!aura) { target.aura = elem; target.auraUntil = this.time + 6; return null; }
    if (aura === elem) { target.auraUntil = this.time + 6; return null; }
    if (elem === 'anemo') return { id: 'swirl', mult: REACTIONS.swirl.mult, aura };
    if (elem === 'geo') return { id: 'crystallize', mult: REACTIONS.crystallize.mult, aura };
    if (aura === 'anemo' || aura === 'geo') {
      target.aura = elem; target.auraUntil = this.time + 6;
      return { id: 'swirl', mult: 1, aura };
    }
    const id = REACTION_PAIRS[pairKey(aura, elem)];
    if (!id) { target.aura = elem; target.auraUntil = this.time + 6; return null; }
    let mult = REACTIONS[id].mult;
    if (id === 'vaporize') mult = elem === 'pyro' ? REACTIONS.vaporize.mult : REACTIONS.vaporize.reverse;
    if (id === 'melt') mult = elem === 'pyro' ? REACTIONS.melt.mult : REACTIONS.melt.reverse;
    target.aura = (id === 'vaporize' || id === 'melt') ? null : elem;
    target.auraUntil = this.time + 6;
    target.lastReaction = id;
    return { id, mult, aura };
  }

  addPoise(e, n) {
    if (!e.boss || e.dead || e.staggerT > 0) return;
    e.poise = Math.max(0, (e.poise ?? e.poiseMax ?? 120) - n);
    if (e.poise <= 0) {
      e.poise = e.poiseMax || 120;
      e.staggerT = 3.0;
      e.action = null; e.actionT = 0; e.windup = 0;
      this.emit('boss:stagger', { id: e.id, name: e.name, dur: 3 });
      this.emit('vfx', { kind: 'bossPhase', x: e.x, y: e.y + 1, z: e.z, color: '#ffd98a' });
      this.hitstop = Math.max(this.hitstop, 0.12);
      this.audio?.play('hitCrit', { volume: 0.8 });
    }
  }

  hurtPlayer(dmg) {
    const p = this.player;
    if (p.iframe > 0 || this.godMode || p.dead) return;
    dmg = Math.max(1, Math.round(dmg));
    if (p.shield > 0) {
      const absorb = Math.min(p.shield, dmg);
      p.shield -= absorb; dmg -= absorb;
      this.emit('vfx', { kind: 'shieldBreak', x: p.x, y: p.y + 1, z: p.z, color: '#ffd98a' });
      if (dmg <= 0) { this.audio?.play('shield', { volume: 0.4 }); return; }
    }
    p.hp -= dmg; p.hurtT = 0.42; p.hitFlash = 0.2; p.iframe = 0.4;
    this.emit('hit', { target: 'player', dmg, crit: false, elem: 'physical', x: p.x, y: p.y + 1.9, z: p.z, kind: 'player' });
    this.view?.cameraRig?.shake(0.22, 5.5);
    this.audio?.play('enemyHurt', { volume: 0.5 });
    if (p.hp <= 0) {
      p.hp = 0; p.dead = true; p.deadT = 0; this.hpById[p.charId] = 0;
      this.audio?.play('death', { volume: 0.7 });
    }
  }

  killEnemy(e) {
    if (e.dead) return;
    if (this.netClient && e.boss) { e.hp = Math.max(1, e.hp); return; }
    e.dead = true; e.deathT = 0; e.hp = 0;
    const p = this.player;
    this.gainEnergy(e.boss ? 25 : 3);
    const mora = e.boss ? 4000 : e.elite ? 180 : 40;
    state.stats.kills += 1;
    state.player.mora += mora;
    state.player.adventureExp = (state.player.adventureExp || 0) + (e.boss ? 500 : e.elite ? 80 : 18);
    addCharacterExp(p.charId, e.boss ? 600 : e.elite ? 120 : 28);
    if (Math.random() < (e.boss ? 1 : 0.22)) state.player.primogems += e.boss ? 120 : 6;
    const chapter = e.chapter || 1;
    for (const tag of TAGS(e)) questEvent('kill', tag, chapter, 1);
    if (e.boss) {
      const t = Math.max(0.1, this.time - (this.bossStartTime || this.time));
      state.records = state.records || { fastest: {}, maxDamage: 0 };
      state.records.fastest = state.records.fastest || {};
      if (!state.records.fastest[chapter] || t < state.records.fastest[chapter]) state.records.fastest[chapter] = +t.toFixed(1);
      defeatBoss(chapter); this.boss = null; this.emit('boss:end', { chapter, time: t });
    }
    this.emit('enemy:die', { id: e.id, defId: e.defId, chapter, x: e.x, z: e.z, elite: e.elite, boss: e.boss });
    this.emit('vfx', { kind: e.boss ? 'bossDie' : 'die', x: e.x, y: e.y + 1, z: e.z, color: e.def.color });
    this.audio?.play('enemyDie', { volume: 0.5 });
    save();
  }

  knockback(e, dir, power) {
    if (e.boss) return;
    e.x += Math.sin(dir) * power * 0.18;
    e.z += Math.cos(dir) * power * 0.18;
  }

  // ── 敌人 ──────────────────────────────────────────────
  spawnEnemy(defId, x, z, opts = {}) {
    const def = ENEMY_BY_ID[defId];
    if (!def) return null;
    const hp = Math.round((opts.hp || def.hp) * (opts.hpMul || 1));
    const e = {
      id: this.nextId++, defId, def, name: def.name, elem: def.elem, boss: !!def.boss, elite: !!def.elite,
      x, z, y: heightAt(x, z) + (def.ai === 'flyer' ? 2.4 : 0), rot: 0,
      hp, maxHP: hp, atk: def.atk, defense: def.def, speed: def.speed, radius: def.radius,
      guard: opts.guard ?? (def.boss ? 0.42 : def.elite ? 0.78 : 1),
      aura: def.elem !== 'physical' ? def.elem : null, auraUntil: this.time + 6, resShred: 0, dot: null,
      dead: false, deathT: 0, hitFlash: 0, cd: rand(0.5, 1.4), windup: 0, action: null, actionT: 0,
      phase: 1, chapter: opts.chapter || def.chapter || this.chapter, home: { x, z }, vx: 0, vz: 0,
      chargeT: 0, attackAnim: 0, shield: 0, awake: !def.boss, invuln: 0,
      poiseMax: def.boss ? 120 : 0, poise: def.boss ? 120 : 0, staggerT: 0,
    };
    this.enemies.push(e);
    if (e.boss) {
      this.boss = e; this.bossStartTime = this.time;
      const lore = BOSS_LORE[e.chapter];
      this.emit('boss:line', { name: e.name, text: lore ? lore.intro : '碑下的东西醒了。', kind: 'intro' });
    }
    return e;
  }

  spawnBoss(chapter, x, z) {
    const id = BOSS_BY_CHAPTER[chapter] || 'boss_wind';
    const c = CHAPTER_BY_ID[chapter];
    const pos = c ? c.bossPos : { x, z };
    const e = this.spawnEnemy(id, x ?? pos.x, z ?? pos.z, { chapter });
    if (e) this.emit('ui:toast', { text: `${e.name} 在碑下苏醒`, kind: 'boss' });
    return e;
  }

  updateEnemies(dt) {
    const p = this.player;
    const now = this.time;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.attackAnim = Math.max(0, e.attackAnim - dt);
      if (e.resShredUntil && now > e.resShredUntil) e.resShred = 0;
      if (e.dot && now < e.dot.until) {
        if (now >= e.dot.next) {
          e.dot.next += 0.5;
          this.rawDamage(e, Math.round(e.dot.dps * 0.5), e.dot.elem, false);
          if (e.dead) continue;
        }
      }
      if (e.dead) {
        e.deathT += dt;
        if (e.deathT > 1.4) this.enemies.splice(i, 1);
        continue;
      }
      if (p.dead) { e.windup = 0; continue; }
      if (e.def.ai === 'dummy') { e.y = heightAt(e.x, e.z); e.cd = 1; continue; }
      const dx = p.x - e.x, dz = p.z - e.z;
      const d = Math.hypot(dx, dz) || 0.001;
      if (d > 30 && !e.boss) continue;
      if (e.boss && !e.awake) {
        if (d > 20) continue;
        e.awake = true;
        this.emit('boss:spawn', { id: e.id, name: e.name, hp: e.maxHP, maxHP: e.maxHP, elem: e.elem, chapter: e.chapter });
        this.audio?.play('boss', { volume: 0.6 });
      }
      const dir = Math.atan2(dx, dz);
      e.rot = dampAngle(e.rot, dir, 6, dt);
      if (e.boss) { this.updateBoss(e, dt, d, dir); continue; }
      e.cd -= dt;
      if (e.windup > 0) {
        e.windup -= dt;
        if (e.windup <= 0) this.enemyStrike(e, d, dir);
        continue;
      }
      const touch = 1.5 + e.radius + 0.4;
      if (e.def.ai === 'ranged') {
        if (d < 5.2) this.moveEnemy(e, dir + Math.PI, e.speed * 0.8, dt);
        else if (d > 9.5) this.moveEnemy(e, dir, e.speed * 0.8, dt);
        if (e.cd <= 0 && d < 16) { e.windup = 0.55; e.cd = rand(1.8, 2.6); }
      } else if (e.def.ai === 'charger') {
        if (e.chargeT > 0) {
          e.chargeT -= dt;
          this.moveEnemy(e, e.rot, 11, dt);
          if (d < touch) { this.enemyStrike(e, d, dir, true); e.chargeT = 0; }
        } else if (d < 13 && e.cd <= 0) {
          e.windup = 0.65; e.cd = rand(2.4, 3.4);
        } else if (d > touch) this.moveEnemy(e, dir, e.speed, dt);
      } else if (e.def.ai === 'flyer') {
        e.y = heightAt(e.x, e.z) + 2.2 + Math.sin(now * 2 + e.id) * 0.35;
        if (d > 9) this.moveEnemy(e, dir, e.speed, dt);
        else if (d < 4) this.moveEnemy(e, dir + Math.PI, e.speed * 0.7, dt);
        else this.moveEnemy(e, dir + Math.PI / 2, e.speed * 0.5, dt);
        if (e.cd <= 0 && d < 15) { e.windup = 0.5; e.cd = rand(2.0, 3.0); }
      } else {
        if (d > touch) this.moveEnemy(e, dir, e.speed, dt);
        if (e.cd <= 0 && d < touch + 1.2) { e.windup = 0.42; e.cd = rand(1.5, 2.3); }
      }
      e.y = e.def.ai === 'flyer' ? e.y : heightAt(e.x, e.z);
    }
  }

  moveEnemy(e, dir, speed, dt) {
    let nx = e.x + Math.sin(dir) * speed * dt;
    let nz = e.z + Math.cos(dir) * speed * dt;
    for (const o of this.enemies) {
      if (o === e || o.dead) continue;
      const dx = nx - o.x, dz = nz - o.z;
      const dd = dx * dx + dz * dz;
      const min = e.radius + o.radius;
      if (dd < min * min && dd > 0.0001) {
        const f = (min - Math.sqrt(dd)) / min;
        nx += dx * f; nz += dz * f;
      }
    }
    const [cx, cz] = clampWorld(nx, nz);
    e.x = cx; e.z = cz;
    if (e.def.ai !== 'flyer') e.y = heightAt(e.x, e.z);
  }

  enemyStrike(e, d, dir, charge = false) {
    e.attackAnim = 0.3;
    if (e.def.ai === 'ranged' || e.def.ai === 'flyer') {
      const n = e.elite ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const a = dir + (i - (n - 1) / 2) * 0.18;
        this.spawnProjectile({
          x: e.x, y: e.y + 1.2, z: e.z, vx: Math.sin(a) * 10, vz: Math.cos(a) * 10,
          dmg: e.atk * 0.9, elem: e.elem, from: 'enemy', radius: 0.5,
        });
      }
      this.audio?.play('cast', { volume: 0.25, rate: 0.7 });
    } else if (d < 2.4 + e.radius + (charge ? 1.2 : 0)) {
      this.hurtPlayer(e.atk * (charge ? 1.35 : 1));
      this.emit('vfx', { kind: 'enemySlash', x: e.x + Math.sin(dir) * 1.2, y: e.y + 1, z: e.z + Math.cos(dir) * 1.2, color: e.def.color });
    }
    if (e.def.ai === 'charger') e.chargeT = 0.45;
  }

  updateBoss(e, dt, d, dir) {
    const p = this.player;
    const now = this.time;
    if (e.staggerT > 0) {
      e.staggerT = Math.max(0, e.staggerT - dt);
      e.y = heightAt(e.x, e.z);
      if (e.staggerT === 0) { e.cd = 1.2; e.invuln = 0; }
      return;
    }
    if (e.phase === 1 && e.hp < e.maxHP * 0.5) {
      e.phase = 2; e.action = null; e.invuln = 1.6; e.cd = 1.4;
      this.emit('boss:phase', { id: e.id, phase: 2, name: e.name });
      this.emit('boss:line', { name: e.name, text: (BOSS_LORE[e.chapter]?.phase) || '它认真起来了。', kind: 'phase' });
      this.emit('vfx', { kind: 'bossPhase', x: e.x, y: e.y + 2, z: e.z, color: '#ff9a6a' });
      this.view?.cameraRig?.shake(0.4, 7);
      this.audio?.play('boss', { volume: 0.7 });
      return;
    }
    if (e.invuln > 0) { e.invuln -= dt; return; }
    e.cd -= dt;
    if (e.action) {
      e.actionT += dt;
      if (e.action.type === 'slam' && !e.action.hit && e.actionT >= 0.8) {
        e.action.hit = true;
        if (Math.hypot(p.x - e.x, p.z - e.z) < 5.2) this.hurtPlayer(e.atk * 1.6);
        this.emit('vfx', { kind: 'bossSlam', x: e.x, y: e.y, z: e.z, color: e.def.color, radius: 5.2 });
        this.view?.cameraRig?.shake(0.35, 6);
        this.audio?.play('explosion', { volume: 0.6 });
      }
      if (e.action.type === 'charge' && e.actionT < 0.9) {
        this.moveEnemy(e, e.action.dir, 14, dt);
        if (d < 4.5) this.hurtPlayer(e.atk * 1.2);
      }
      if (e.action.type === 'fan' && !e.action.hit && e.actionT >= 0.65) {
        e.action.hit = true;
        const n = e.phase === 2 ? 7 : 5;
        for (let i = 0; i < n; i++) {
          const a = e.action.dir + (i - (n - 1) / 2) * 0.16;
          this.spawnProjectile({
            x: e.x, y: e.y + 1.8, z: e.z, vx: Math.sin(a) * 9, vz: Math.cos(a) * 9,
            dmg: e.atk * 0.85, elem: e.elem, from: 'enemy', radius: 0.7,
          });
        }
        this.audio?.play('cast', { volume: 0.5, rate: 0.5 });
      }
      if (e.action.type === 'rain' && !e.action.hit && e.actionT >= 0.7) {
        e.action.hit = true;
        for (let i = 0; i < 3; i++) {
          const a = now + i * 2.1;
          const tx = p.x + Math.cos(a) * 3.5, tz = p.z + Math.sin(a) * 3.5;
          this.addZone({ x: tx, z: tz, r: 3.4, dur: 1.2, dps: e.atk * 1.2, elem: e.elem, from: 'enemy', tick: 0.35, telegraph: 0.65 });
        }
      }
      if (e.action.type === 'rockfall' && !e.action.hit && e.actionT >= 0.75) {
        e.action.hit = true;
        const sx = e.x + Math.cos(e.id * 1.7) * 9;
        const sz = e.z + Math.sin(e.id * 1.7) * 9;
        this.addZone({ x: sx, z: sz, r: 3.6, dur: 2.8, safe: true, from: 'enemy', telegraph: 0.1, tick: 0.5 });
        for (let i = 0; i < 5; i++) {
          const tx = p.x + (Math.random() - 0.5) * 16;
          const tz = p.z + (Math.random() - 0.5) * 16;
          this.addZone({ x: tx, z: tz, r: 2.5, dur: 1.4, dps: e.atk * 1.1, elem: 'geo', from: 'enemy', tick: 0.35, telegraph: 0.85 });
        }
        this.emit('boss:mechanic', { text: '岩落 · 站进绿圈', color: '#6fe0a0' });
        this.audio?.play('explosion', { volume: 0.5 });
      }
      if (e.actionT > (e.action.dur || 1.4)) { e.action = null; e.cd = e.phase === 2 ? 1.3 : 2.0; }
      return;
    }
    if (d > 5) this.moveEnemy(e, dir, e.speed * (e.phase === 2 ? 1.25 : 1), dt);
    if (e.cd > 0) return;
    if (e.defId === 'boss_rock' && Math.random() < 0.4) e.action = { type: 'rockfall', dur: 2.5, dir };
    else if (d < 6) e.action = { type: 'slam', dur: 1.4, dir };
    else if (d < 15 && Math.random() < 0.6) e.action = { type: 'charge', dur: 1.5, dir };
    else if (e.phase === 2 && Math.random() < 0.45) e.action = { type: 'rain', dur: 1.8, dir };
    else e.action = { type: 'fan', dur: 1.5, dir };
    e.actionT = 0;
    this.emit('vfx', { kind: 'telegraph', x: e.x, y: e.y, z: e.z, color: '#ff5a4a', radius: e.action.type === 'slam' ? 5.2 : 3 });
  }

  spawnProjectile(o) {
    this.projectiles.push({
      id: this.nextId++, x: o.x, y: o.y, z: o.z, vx: o.vx, vz: o.vz, vy: o.vy || 0,
      dmg: o.dmg, elem: o.elem || 'physical', from: o.from || 'player',
      life: o.life || 1.6, radius: o.radius || 0.6, pierce: o.pierce || 1, hit: new Set(),
    });
  }

  updateProjectiles(dt) {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      b.life -= dt;
      const px = b.x, pz = b.z;
      b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
      let gone = b.life <= 0;
      for (const o of this.world?.pillars || []) {
        if (this.segDist2(px, pz, b.x, b.z, o.x, o.z) < Math.pow((o.r || 1) + 0.35, 2)) { gone = true; break; }
      }
      if (b.from === 'player') {
        for (const e of this.enemies) {
          if (e.dead || b.hit.has(e.id)) continue;
          if (dist2(b.x, b.z, e.x, e.z) < Math.pow(e.radius + b.radius, 2)) {
            b.hit.add(e.id);
            this.damage(e, { atk: b.dmg, mult: 1, elem: b.elem, source: 'player' });
            if (b.hit.size >= b.pierce) gone = true;
          }
        }
      } else if (!p.dead && dist2(b.x, b.z, p.x, p.z) < Math.pow(0.45 + b.radius, 2)) {
        this.hurtPlayer(b.dmg); gone = true;
      }
      if (gone) this.projectiles.splice(i, 1);
    }
  }

  addZone(z) {
    this.zones.push({
      id: this.nextId++, x: z.x, z: z.z, r: z.r, until: this.time + (z.dur || 4),
      dps: z.dps || 0, elem: z.elem || 'physical', from: z.from || 'player',
      tick: z.tick || 0.8, next: this.time + 0.15, telegraph: z.telegraph || 0,
      born: this.time, safe: !!z.safe,
    });
  }

  updateZones(dt) {
    const p = this.player;
    const safe = this.zones.some(s => s.safe && this.time < s.until && dist2(p.x, p.z, s.x, s.z) < s.r * s.r);
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (this.time > z.until) { this.zones.splice(i, 1); continue; }
      if (z.telegraph && this.time < z.born + z.telegraph) continue;
      if (this.time >= z.next) {
        z.next += z.tick;
        if (z.from === 'player') {
          for (const e of this.enemiesInRadius(z.x, z.z, z.r)) {
            this.damage(e, { atk: z.dps, mult: 1, elem: z.elem, source: 'player', poise: 1 });
          }
        } else if (!z.safe && !safe && !p.dead && dist2(p.x, p.z, z.x, z.z) < z.r * z.r) {
          this.hurtPlayer(z.dps * 0.7);
        }
      }
    }
  }

  segDist2(ax, az, bx, bz, cx, cz) {
    const vx = bx - ax, vz = bz - az;
    const wx = cx - ax, wz = cz - az;
    const len2 = vx * vx + vz * vz;
    let t = len2 > 0 ? (wx * vx + wz * vz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const dx = ax + vx * t - cx, dz = az + vz * t - cz;
    return dx * dx + dz * dz;
  }

  enemiesInRadius(x, z, r) {
    return this.enemies.filter(e => !e.dead && e.awake !== false && dist2(e.x, e.z, x, z) <= r * r);
  }
  enemiesInCone(x, z, rot, range, half, max) {
    const out = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dz = e.z - z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      const a = Math.atan2(dx, dz);
      const diff = Math.abs(((a - rot + Math.PI) % TAU + TAU) % TAU - Math.PI);
      if (diff <= half) out.push(e);
      if (out.length >= max) break;
    }
    return out;
  }
  findTarget(range = 10) {
    if (this.lockTarget && !this.lockTarget.dead && dist2(this.player.x, this.player.z, this.lockTarget.x, this.lockTarget.z) < range * range * 2.56) {
      return this.lockTarget;
    }
    let best = null, bd = range * range;
    for (const e of this.enemies) {
      if (e.dead || e.awake === false) continue;
      const d = dist2(this.player.x, this.player.z, e.x, e.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  toggleLock() {
    if (this.lockTarget) { this.lockTarget = null; this.lockUntil = 0; return; }
    const t = this.findTarget(18);
    this.lockTarget = t; this.lockUntil = this.time + 2.5;
  }
  clearLock() { this.lockTarget = null; this.lockUntil = 0; }

  killAll() {
    for (const e of this.enemies) if (!e.dead) this.killEnemy(e);
  }

  snapshot() {
    const p = this.player;
    return {
      player: {
        x: p.x, y: p.y, z: p.z, rot: p.rot, state: p.state, speed: p.speed,
        hp: p.hp, maxHP: p.maxHP, energy: p.energy, energyMax: p.energyMax,
        stamina: p.stamina, shield: p.shield, dead: p.dead, gliding: p.gliding,
        grounded: p.grounded, charId: p.charId, attackT: p.attackT, combo: this.comboIndex,
        chargeT: p.chargeT, hurtT: p.hurtT, iframe: p.iframe, skillCd: p.skillCd, skillCdMax: p.skillCdMax, burstT: p.burstT,
      },
      enemies: this.enemies.map(e => ({
        id: e.id, defId: e.defId, x: e.x, y: e.y, z: e.z, rot: e.rot, hp: e.hp, maxHP: e.maxHP,
        elem: e.elem, boss: e.boss, elite: e.elite, dead: e.dead, phase: e.phase, scale: e.def.scale,
        color: e.def.color, name: e.name, attackAnim: e.attackAnim, windup: e.windup, hitFlash: e.hitFlash,
        target: e === this.lockTarget,
      })),
      projectiles: this.projectiles.map(b => ({ id: b.id, x: b.x, y: b.y, z: b.z, from: b.from, elem: b.elem, radius: b.radius })),
      zones: this.zones.map(z => ({ id: z.id, x: z.x, z: z.z, r: z.r, from: z.from, elem: z.elem, telegraph: z.telegraph, born: z.born, until: z.until, safe: z.safe })),
      lockId: this.lockTarget ? this.lockTarget.id : null,
      boss: this.boss && this.boss.awake ? { id: this.boss.id, name: this.boss.name, hp: this.boss.hp, maxHP: this.boss.maxHP, phase: this.boss.phase, poise: this.boss.poise, poiseMax: this.boss.poiseMax, staggerT: this.boss.staggerT } : null,
    };
  }
}

Combat.prototype.attack = function(kind){ if (kind === 'heavy') { this.player.chargeT = 0.4; this.startAttack('heavy'); } else this.startAttack('normal'); };
export function createCombat(opts) { return new Combat(opts); }
