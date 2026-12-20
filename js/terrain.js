// Aetheria Echo — 解析高度场（纯函数，浏览器/Node 共用）
import { fbm2, noise2, smoothstep, clamp, TAU } from './util.js';

export const WORLD_SIZE = 480;
export const WATER_LEVEL = 0.35;

export const REGIONS = {
  c0: { id: 0, name: '回响原野', x: 0, z: 0, r: 60, color: '#7fae63' },
  c1: { id: 1, name: '风起之野', x: -110, z: -90, r: 88, color: '#86b56a' },
  c2: { id: 2, name: '苍岩台地', x: 90, z: -80, r: 86, color: '#b08a5c' },
  c3: { id: 3, name: '墟海', x: -80, z: 100, r: 88, color: '#4e8f9c' },
  c4: { id: 4, name: '熔风谷', x: 110, z: 100, r: 86, color: '#a05a45' },
};

const regionList = Object.values(REGIONS);

export function regionAt(x, z) {
  let best = REGIONS.c0, bd = 1e9;
  for (const r of regionList) {
    const dx = x - r.x, dz = z - r.z;
    const d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = r; }
  }
  return bd < best.r * best.r * 1.35 ? best : REGIONS.c0;
}

function regionMask(x, z, r, radius) {
  const dx = x - r.x, dz = z - r.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  return 1 - smoothstep(radius * 0.62, radius, d);
}

// 解析高度场：玩家 / 敌人 / 相机 / 植被共用
export function heightAt(x, z) {
  let h = 2.1 + fbm2(x * 0.011, z * 0.011, { octaves: 4, seed: 11 }) * 3.1;
  h += fbm2(x * 0.052, z * 0.052, { octaves: 2, seed: 29 }) * 0.42;

  // 风起之野：平缓草坡 + 一条浅沟
  const m1 = regionMask(x, z, REGIONS.c1, REGIONS.c1.r);
  h = h * (1 - m1 * 0.35) + m1 * (2.6 + fbm2(x * 0.02, z * 0.02, { seed: 41 }) * 1.5);
  const gx = x + 110, gz = z + 90;
  h -= m1 * 0.7 * Math.exp(-(gx * gx * 0.004 + gz * gz * 0.00035));

  // 苍岩台地：抬升的方山，边缘陡
  const m2 = regionMask(x, z, REGIONS.c2, REGIONS.c2.r);
  const plateau = smoothstep(0.25, 0.8, m2);
  h += plateau * 4.2;
  h += m2 * Math.max(0, noise2(x * 0.07, z * 0.07, 71)) * 0.8;

  // 墟海：下陷湖盆，水面 0.35；中央岛 + 三座碑岛 + Boss 岛
  const m3 = regionMask(x, z, REGIONS.c3, REGIONS.c3.r);
  h -= m3 * 6.2 * smoothstep(0.0, 0.75, m3);
  h += m3 * fbm2(x * 0.04, z * 0.04, { seed: 91 }) * 0.35;
  if (m3 > 0.01) {
    const isl = (ix, iz, ir, ih) => {
      const d = Math.hypot(x - ix, z - iz);
      return ih * (1 - smoothstep(ir * 0.55, ir, d));
    };
    h = Math.max(h, isl(-80, 100, 13, 1.25));
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3;
      h = Math.max(h, isl(-80 + Math.cos(a) * 22, 100 + Math.sin(a) * 22, 7.5, 1.0));
    }
    h = Math.max(h, isl(-80, 120, 17, 1.5));
  }

  // 熔风谷：环形山 + 中央火口
  const dx4 = x - REGIONS.c4.x, dz4 = z - REGIONS.c4.z;
  const d4 = Math.sqrt(dx4 * dx4 + dz4 * dz4);
  if (d4 < 95) {
    const rim = Math.exp(-Math.pow((d4 - 52) / 14, 2)) * 4.6;
    const cone = Math.max(0, 1 - d4 / 40) * 2.4;
    const crater = Math.exp(-Math.pow(d4 / 15, 2)) * 3.0;
    h += rim + cone - crater;
  }

  // 世界边缘山脉
  const edge = Math.max(Math.abs(x), Math.abs(z));
  h += smoothstep(185, 238, edge) * (9 + fbm2(x * 0.03, z * 0.03, { seed: 5 }) * 5);

  // 出生地平整
  const sd = Math.sqrt(x * x + (z - 6) * (z - 6));
  h = h * smoothstep(6, 22, sd) + 2.4 * (1 - smoothstep(6, 22, sd));
  return h;
}

export function normalAt(x, z, out) {
  const e = 0.35;
  const hL = heightAt(x - e, z), hR = heightAt(x + e, z);
  const hD = heightAt(x, z - e), hU = heightAt(x, z + e);
  const nx = hL - hR, ny = 2 * e, nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  if (out) { out.x = nx / len; out.y = ny / len; out.z = nz / len; return out; }
  return { x: nx / len, y: ny / len, z: nz / len };
}

export function slopeAt(x, z) {
  const n = normalAt(x, z);
  return 1 - clamp(n.y, 0, 1);
}

export function isWater(x, z) {
  return heightAt(x, z) < WATER_LEVEL - 0.05;
}

export function clampWorld(x, z) {
  const R = WORLD_SIZE / 2 - 8;
  return [clamp(x, -R, R), clamp(z, -R, R)];
}

// 任务/场景用的固定点（与 content 的 marker 对齐）
export const LANDMARKS = {
  spawn: { x: 0, z: 6 },
  hub: { x: 0, z: -8 },
  c1_wp: { x: -110, z: -82 },
  c2_wp: { x: 90, z: -72 },
  c3_wp: { x: -80, z: 108 },
  c4_wp: { x: 110, z: 108 },
  c1_boss: { x: -110, z: -70 },
  c2_boss: { x: 90, z: -60 },
  c3_boss: { x: -80, z: 120 },
  c4_boss: { x: 110, z: 120 },
};

export function angleTo(ax, az, bx, bz) {
  return Math.atan2(bx - ax, bz - az);
}
export function wrapAngle(a) {
  return ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
}
