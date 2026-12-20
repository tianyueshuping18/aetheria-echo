// Aetheria Echo — 2D 俯视视图（同一套世界/战斗状态的降级渲染）
import { heightAt, regionAt, WATER_LEVEL, WORLD_SIZE, REGIONS } from './terrain.js';
import { bus } from './util.js';

let _mapCache = null;
export function makeWorldMap(size = 480) {
  if (_mapCache && _mapCache.width === size) return _mapCache;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const half = size / 2;
  const scale = WORLD_SIZE / size;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px - half) * scale, z = (py - half) * scale;
      const h = heightAt(x, z);
      const reg = regionAt(x, z);
      let r, gg, b;
      if (h < WATER_LEVEL) {
        const t = Math.min(1, (WATER_LEVEL - h) / 4);
        r = 32 + 30 * (1 - t); gg = 92 + 40 * (1 - t); b = 112 + 30 * (1 - t);
      } else {
        const c0 = reg.color;
        r = parseInt(c0.slice(1, 3), 16); gg = parseInt(c0.slice(3, 5), 16); b = parseInt(c0.slice(5, 7), 16);
        const shade = Math.max(-26, Math.min(26, (h - 3) * 3));
        r = Math.max(0, Math.min(255, r + shade));
        gg = Math.max(0, Math.min(255, gg + shade));
        b = Math.max(0, Math.min(255, b + shade));
        const n = ((Math.sin(x * 0.23) * Math.cos(z * 0.19) + 1) * 7) | 0;
        r += n; gg += n; b += n;
      }
      const i = (py * size + px) * 4;
      img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // 区域边界淡淡的金线
  g.strokeStyle = 'rgba(232,198,122,.16)';
  g.lineWidth = 1.2;
  for (const r of Object.values(REGIONS)) {
    if (!r.id) continue;
    g.beginPath();
    g.arc(half + r.x / scale, half + r.z / scale, r.r / scale, 0, Math.PI * 2);
    g.stroke();
  }
  _mapCache = c;
  return c;
}

export class TwoView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.map = makeWorldMap(480);
    this.zoom = 9;
    this.time = 0;
    this.floats = [];
    this.resize();
    bus.on('hit', p => this.addFloat(p));
    bus.on('reaction', p => this.floats.push({ x: p.x, z: p.z, text: p.name, life: 1.1, max: 1.1, color: p.color, size: 12 }));
  }
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.w = w; this.h = h; this.dpr = dpr;
    this.zoom = Math.max(5.5, Math.min(w, h) / 78);
  }
  addFloat(p) {
    this.floats.push({
      x: p.x, z: p.z, text: (p.crit ? '✦' : '') + p.dmg, life: 0.85, max: 0.85,
      color: p.reactionColor || (p.target === 'player' ? '#ff6a5a' : p.crit ? '#ffd98a' : '#fff3e0'),
      size: p.crit ? 18 : 14,
    });
  }
  render(snap, world, quest) {
    const g = this.ctx;
    const p = snap.player;
    this.time += 0.016;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = '#0b1116'; g.fillRect(0, 0, this.w, this.h);
    const z = this.zoom;
    const cx = this.w / 2 - p.x * z;
    const cz = this.h / 2 - p.z * z;
    g.save();
    g.translate(cx, cz);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.map, -240 * z, -240 * z, 480 * z, 480 * z);
    // 区域名
    for (const r of Object.values(REGIONS)) {
      if (!r.id) continue;
      g.fillStyle = 'rgba(242,232,216,.22)';
      g.font = '600 11px "Songti SC",serif';
      g.textAlign = 'center';
      g.fillText(r.name, r.x * z, (r.z - 34) * z);
    }
    // 可交互物
    if (world) {
      for (const it of world.interactables) {
        if (!world.isActive(it)) continue;
        const x = it.x * z, y = it.z * z;
        if (it.kind === 'waypoint') { g.fillStyle = '#8fe3ff'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.strokeStyle = '#8fe3ff88'; g.beginPath(); g.arc(x, y, 10, 0, 7); g.stroke(); }
        else if (it.kind === 'monument') { g.fillStyle = '#e8c67a'; g.fillRect(x - 2, y - 7, 4, 9); }
        else if (it.kind === 'chest') { g.fillStyle = '#d8a850'; g.fillRect(x - 3, y - 3, 6, 5); }
        else if (it.kind === 'boss') { g.strokeStyle = '#ff7a5a'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 16, 0, 7); g.stroke(); }
        else if (it.kind === 'npc') { g.fillStyle = '#c8e8c0'; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); }
      }
    }
    // 任务点
    if (quest) {
      const qx = quest.x * z, qy = quest.z * z;
      g.strokeStyle = '#ffd98a'; g.lineWidth = 2;
      g.beginPath(); g.arc(qx, qy, 12 + Math.sin(this.time * 4) * 2, 0, 7); g.stroke();
      g.fillStyle = '#ffd98a'; g.beginPath(); g.moveTo(qx, qy - 20); g.lineTo(qx - 5, qy - 28); g.lineTo(qx + 5, qy - 28); g.fill();
    }
    // 区域
    for (const zn of snap.zones) {
      g.strokeStyle = zn.from === 'player' ? '#ffe0a0aa' : '#ff5a4aaa';
      g.lineWidth = 2;
      g.beginPath(); g.arc(zn.x * z, zn.z * z, zn.r * z, 0, 7); g.stroke();
      g.fillStyle = zn.from === 'player' ? '#ffe0a012' : '#ff5a4a12'; g.fill();
    }
    // 敌人
    for (const e of snap.enemies) {
      if (e.dead) continue;
      const ex = e.x * z, ey = e.z * z;
      g.fillStyle = e.color || '#888';
      g.beginPath(); g.arc(ex, ey, Math.max(4, e.scale * 4.5), 0, 7); g.fill();
      g.strokeStyle = '#0008'; g.lineWidth = 1.5; g.stroke();
      if (e.hp < e.maxHP) {
        const w = 26;
        g.fillStyle = '#000a'; g.fillRect(ex - w / 2, ey - 14, w, 3);
        g.fillStyle = e.boss ? '#ff8a5a' : '#e8c67a'; g.fillRect(ex - w / 2, ey - 14, w * (e.hp / e.maxHP), 3);
      }
      if (e.boss) { g.strokeStyle = '#ff8a5a66'; g.beginPath(); g.arc(ex, ey, 26, 0, 7); g.stroke(); }
    }
    // 投射物
    for (const b of snap.projectiles) {
      g.fillStyle = b.from === 'player' ? '#ffe0a0' : '#ff6a5a';
      g.beginPath(); g.arc(b.x * z, b.z * z, 2.4, 0, 7); g.fill();
    }
    // 玩家
    g.save();
    g.translate(p.x * z, p.z * z);
    g.rotate(p.rot + Math.PI);
    g.fillStyle = p.dead ? '#666' : '#fff3d6';
    g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill();
    g.strokeStyle = '#e8c67a'; g.lineWidth = 1.5; g.stroke();
    g.restore();
    g.strokeStyle = '#e8c67a44'; g.beginPath(); g.arc(p.x * z, p.z * z, 14, 0, 7); g.stroke();
    // 浮动数字
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= 0.016;
      if (f.life <= 0) { this.floats.splice(i, 1); continue; }
      const a = Math.min(1, f.life / 0.3);
      g.globalAlpha = a;
      g.fillStyle = f.color;
      g.font = `800 ${f.size}px -apple-system,sans-serif`;
      g.textAlign = 'center';
      g.fillText(f.text, f.x * z, (f.z * z) - (1 - f.life / f.max) * 26);
      g.globalAlpha = 1;
    }
    g.restore();
    // 暗角
    const vg = g.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.35, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.62)');
    g.fillStyle = vg; g.fillRect(0, 0, this.w, this.h);
    g.fillStyle = 'rgba(232,198,122,.55)'; g.font = '10px sans-serif'; g.textAlign = 'center';
    g.fillText('2D 战术视图 · V 切回 3D', this.w / 2, this.h - 10);
  }
}
