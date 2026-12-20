// Aetheria Echo — 3D 世界（地形 / 天空 / 水 / 草 / 树 / 点位 / 天气）
import * as THREE from 'three';
import {
  heightAt, regionAt, REGIONS, WATER_LEVEL, WORLD_SIZE,
} from './terrain.js';
import { CHAPTERS, CHAPTER_BY_ID, NPCS, QUESTS } from './data.js';
import { state } from './state.js';
import { makeRng, clamp, damp, smoothstep, TAU } from './util.js';

const tmpColor = new THREE.Color();

function gradientMap(steps = 4) {
  const data = new Uint8Array(steps * 4);
  const vals = [72, 132, 204, 255];
  for (let i = 0; i < steps; i++) {
    const v = vals[Math.min(vals.length - 1, i)];
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function glowTexture(color = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grd.addColorStop(0, color);
  grd.addColorStop(0.25, color);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function runeTexture(color = '#ffd98a') {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 256);
  g.strokeStyle = color; g.lineWidth = 5; g.lineCap = 'round';
  g.shadowColor = color; g.shadowBlur = 12;
  g.beginPath();
  g.moveTo(64, 22); g.lineTo(64, 232);
  g.moveTo(30, 64); g.lineTo(64, 98); g.lineTo(98, 64);
  g.moveTo(30, 150); g.lineTo(64, 118); g.lineTo(98, 150);
  g.moveTo(40, 196); g.quadraticCurveTo(64, 214, 88, 196);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class World {
  constructor(scene, { quality = 'high' } = {}) {
    this.scene = scene;
    this.quality = quality;
    this.chapter = 1;
    this.time = 0;
    this.root = new THREE.Group();
    this.root.name = 'world';
    scene.add(this.root);
    this.interactables = [];
    this.chestEntries = [];
    this.monuments = [];
    this.waypoints = [];
    this.npcGroups = {};
    this.npcById = {};
    this.altars = [];
    this.pillars = [];
    this.grass = null; this.trees = null; this.rocks = null;
    this.weather = null;
    this.targetSky = { top: new THREE.Color('#8fc8e8'), bottom: new THREE.Color('#d8e8e0'), sun: new THREE.Color('#fff2d0'), fog: new THREE.Color('#cfe6e2') };
    this.curSky = { top: new THREE.Color('#8fc8e8'), bottom: new THREE.Color('#d8e8e0'), sun: new THREE.Color('#fff2d0'), fog: new THREE.Color('#cfe6e2') };
    this.build();
  }

  heightAt(x, z) { return heightAt(x, z); }
  regionAt(x, z) { return regionAt(x, z); }
  chapterAt(x, z) {
    const r = regionAt(x, z);
    return r.id >= 1 && r.id <= 4 ? r.id : this.chapter;
  }

  build() {
    this.buildTerrain();
    this.buildSky();
    this.buildWater();
    this.buildVegetation();
    this.buildPoints();
    this.buildWeather();
    this.setChapter(this.chapter, true);
  }

  buildTerrain() {
    const seg = this.quality === 'low' ? 96 : 160;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const rock = new THREE.Color('#6a655e');
    const sand = new THREE.Color('#c8b486');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const reg = regionAt(x, z);
      const base = new THREE.Color(reg.color || '#7fae63');
      const n = (Math.sin(x * 0.17) * Math.cos(z * 0.13) + 1) * 0.5;
      base.offsetHSL((n - 0.5) * 0.02, 0, (n - 0.5) * 0.06);
      const slope = 1 - clamp((heightAt(x + 0.6, z) - heightAt(x - 0.6, z)) / 1.2, -1, 1) * 0.5;
      tmpColor.copy(base).lerp(rock, smoothstep(0.35, 0.85, slope) * 0.8);
      if (h < WATER_LEVEL + 1.2) tmpColor.lerp(sand, smoothstep(WATER_LEVEL + 1.2, WATER_LEVEL - 0.6, h) * 0.7);
      if (reg.id === 4) tmpColor.offsetHSL(0, 0.02, (h - 1) * 0.006);
      colors[i * 3] = tmpColor.r; colors[i * 3 + 1] = tmpColor.g; colors[i * 3 + 2] = tmpColor.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(4) });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.terrain.name = 'terrain';
    this.root.add(this.terrain);
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(420, 24, 16);
    this.skyUniforms = {
      uTop: { value: new THREE.Color('#6fb2dc') },
      uBottom: { value: new THREE.Color('#e0eee8') },
      uSun: { value: new THREE.Color('#fff2cf') },
      uSunDir: { value: new THREE.Vector3(0.35, 0.6, 0.55).normalize() },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 uTop,uBottom,uSun,uSunDir;
        void main(){
          float h = smoothstep(-0.08, 0.62, vDir.y);
          vec3 col = mix(uBottom, uTop, h);
          float sd = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSun * (pow(sd, 220.0) * 1.4 + pow(sd, 8.0) * 0.08);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.root.add(this.sky);
    this.scene.fog = new THREE.FogExp2(0xcfe6e2, 0.0055);

    // 云：InstancedMesh
    const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
    this.clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, 22);
    this.clouds.frustumCulled = false;
    const rng = makeRng(77);
    this.cloudData = [];
    const d = new THREE.Object3D();
    for (let i = 0; i < 22; i++) {
      const x = (rng() - 0.5) * 700, z = (rng() - 0.5) * 700, y = 62 + rng() * 42;
      const sx = 18 + rng() * 30, sy = 2.5 + rng() * 3, sz = 9 + rng() * 16;
      d.position.set(x, y, z); d.scale.set(sx, sy, sz); d.rotation.y = rng() * TAU;
      d.updateMatrix(); this.clouds.setMatrixAt(i, d.matrix);
      this.cloudData.push({ x, y, z, sx, sy, sz, rot: d.rotation.y, speed: 0.6 + rng() * 1.2 });
    }
    this.root.add(this.clouds);
  }

  buildWater() {
    const geo = new THREE.CircleGeometry(112, 64);
    this.waterUniforms = {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#2a6f86') },
      uShallow: { value: new THREE.Color('#79c8d8') },
      uSunDir: { value: new THREE.Vector3(0.35, 0.6, 0.55).normalize() },
      uSunCol: { value: new THREE.Color('#ffe8b8') },
    };
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: this.waterUniforms,
      vertexShader: `uniform float uTime; varying vec3 vW; varying vec3 vN;
        void main(){
          vec3 p = position;
          p.z += sin(p.x*0.35 + uTime*1.1)*0.10 + cos(p.y*0.42 + uTime*0.8)*0.08;
          vec4 wp = modelMatrix * vec4(p,1.0);
          vW = wp.xyz;
          vN = normalize(mat3(modelMatrix) * vec3(sin(p.x*0.2+uTime)*0.08, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `uniform vec3 uDeep,uShallow,uSunCol,uSunDir; varying vec3 vW; varying vec3 vN;
        void main(){
          vec3 V = normalize(cameraPosition - vW);
          vec3 N = normalize(vN);
          float fres = pow(1.0 - max(dot(N,V),0.0), 3.0);
          vec3 col = mix(uDeep, uShallow, 0.35 + fres*0.5);
          vec3 H = normalize(normalize(uSunDir) + V);
          float spec = pow(max(dot(N,H),0.0), 90.0);
          col += uSunCol * spec * 0.9;
          gl_FragColor = vec4(col, 0.72 + fres*0.2);
        }`,
    });
    this.water = new THREE.Mesh(geo, mat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(-80, WATER_LEVEL, 100);
    this.water.renderOrder = 2;
    this.root.add(this.water);
  }

  buildVegetation() {
    // 草
    const blade = new THREE.BufferGeometry();
    const verts = new Float32Array([
      -0.032, 0, 0, 0.032, 0, 0, 0.014, 0.46, 0,
      -0.032, 0, 0, 0.014, 0.46, 0, -0.014, 0.46, 0,
    ]);
    blade.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    blade.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([
      0, 0.6, 1, 0, 0.6, 1, 0, 0.6, 1, 0, 0.6, 1, 0, 0.6, 1, 0, 0.6, 1,
    ]), 3));
    const grassMat = new THREE.MeshToonMaterial({ side: THREE.DoubleSide, gradientMap: gradientMap(3) });
    grassMat.onBeforeCompile = shader => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uPlayer = { value: new THREE.Vector3() };
      shader.vertexShader = 'uniform float uTime; uniform vec3 uPlayer;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 iw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float sway = sin(uTime*1.8 + iw.x*0.33 + iw.z*0.27) * 0.10 * max(position.y, 0.0);
        transformed.x += sway;
        transformed.z += cos(uTime*1.35 + iw.z*0.41 + iw.x*0.2) * 0.06 * max(position.y, 0.0);
        float pd = distance(iw.xz, uPlayer.xz);
        if (pd < 1.9) {
          vec2 push = normalize(iw.xz - uPlayer.xz + vec2(0.001));
          transformed.xz += push * (1.9 - pd) * 0.30 * max(position.y, 0.0);
        }`);
      grassMat.userData.shader = shader;
    };
    const MAXG = 18000;
    const wantG = this.quality === 'low' ? 4200 : this.quality === 'medium' ? 9000 : 18000;
    this.grass = new THREE.InstancedMesh(blade, grassMat, MAXG);
    this.grass.frustumCulled = false;
    const rng = makeRng(1337);
    const d = new THREE.Object3D();
    let n = 0;
    for (let i = 0; i < MAXG * 3 && n < MAXG; i++) {
      let x, z;
      if (n < MAXG * 0.78) {
        const c = CHAPTERS[(rng() * 4) | 0];
        x = c.center.x + (rng() - 0.5) * 150;
        z = c.center.z + (rng() - 0.5) * 150;
      } else {
        x = (rng() - 0.5) * 430; z = (rng() - 0.5) * 430;
      }
      const h = heightAt(x, z);
      if (h < WATER_LEVEL + 0.25) continue;
      if (Math.abs(heightAt(x + 0.5, z) - h) > 0.55) continue;
      const reg = regionAt(x, z);
      d.position.set(x, h, z);
      d.rotation.y = rng() * TAU;
      d.scale.set(0.8 + rng() * 0.9, 0.8 + rng() * 1.2, 1);
      d.updateMatrix();
      this.grass.setMatrixAt(n, d.matrix);
      const regCol = new THREE.Color(reg.color);
      regCol.offsetHSL((rng() - 0.5) * 0.03, 0.05, (rng() - 0.5) * 0.12);
      if (reg.id === 3) regCol.lerp(new THREE.Color('#6fae7a'), 0.5);
      this.grass.setColorAt(n, regCol);
      n++;
    }
    this.grass.count = Math.min(wantG, n);
    this.root.add(this.grass);

    // 树
    const treeCount = this.quality === 'low' ? 60 : 130;
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 1.9, 6);
    trunkGeo.translate(0, 0.95, 0);
    const trunkMat = new THREE.MeshToonMaterial({ color: 0x5a4436, gradientMap: gradientMap(3) });
    const canopyGeo = new THREE.IcosahedronGeometry(1.05, 1);
    const canopyMat = new THREE.MeshToonMaterial({ color: 0x5d9a56, gradientMap: gradientMap(4) });
    this.trees = new THREE.Group();
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
    trunks.castShadow = canopies.castShadow = this.quality !== 'low';
    let tn = 0;
    for (let i = 0; i < treeCount * 5 && tn < treeCount; i++) {
      const x = (rng() - 0.5) * 400, z = (rng() - 0.5) * 400;
      const h = heightAt(x, z);
      if (h < WATER_LEVEL + 0.8) continue;
      if (Math.abs(heightAt(x + 1, z) - h) > 1.0) continue;
      const reg = regionAt(x, z);
      if (reg.id === 3 && Math.hypot(x + 80, z - 100) < 60) continue;
      d.position.set(x, h, z);
      d.rotation.y = rng() * TAU;
      const s = 0.8 + rng() * 0.7;
      d.scale.set(s, s, s);
      d.updateMatrix();
      trunks.setMatrixAt(tn, d.matrix);
      d.position.y = h + 1.9 * s + 0.55 * s;
      d.scale.set(1.0 * s, 0.9 * s, 1.0 * s);
      d.updateMatrix();
      canopies.setMatrixAt(tn, d.matrix);
      canopies.setColorAt(tn, new THREE.Color(reg.id === 4 ? '#7a6a44' : reg.id === 3 ? '#4f8a6a' : '#5d9a56'));
      tn++;
    }
    trunks.count = canopies.count = tn;
    this.trees.add(trunks, canopies);
    this.root.add(this.trees);

    // 岩石
    const rockGeo = new THREE.IcosahedronGeometry(0.8, 0);
    const rockMat = new THREE.MeshToonMaterial({ color: 0x7a746c, gradientMap: gradientMap(3) });
    this.rocks = new THREE.InstancedMesh(rockGeo, rockMat, 90);
    let rn = 0;
    for (let i = 0; i < 500 && rn < 90; i++) {
      const x = (rng() - 0.5) * 420, z = (rng() - 0.5) * 420;
      const h = heightAt(x, z);
      if (h < WATER_LEVEL) continue;
      d.position.set(x, h + 0.2, z);
      d.rotation.set(rng() * 0.4, rng() * TAU, rng() * 0.4);
      const s = 0.5 + rng() * 1.6;
      d.scale.set(s, s * (0.6 + rng() * 0.6), s);
      d.updateMatrix();
      this.rocks.setMatrixAt(rn++, d.matrix);
    }
    this.rocks.count = rn;
    this.rocks.castShadow = this.quality !== 'low';
    this.root.add(this.rocks);
  }

  buildPoints() {
    // Boss 场地石柱（InstancedMesh，1 draw）
    const pillarGeo = new THREE.CylinderGeometry(0.75, 1.05, 5.0, 6);
    pillarGeo.translate(0, 2.5, 0);
    const pillarMat = new THREE.MeshToonMaterial({ color: 0x6a6258, gradientMap: gradientMap(3) });
    const pillars = new THREE.InstancedMesh(pillarGeo, pillarMat, CHAPTERS.length * 5);
    const rngP = makeRng(4242);
    const dp = new THREE.Object3D();
    let pi = 0;
    for (const c of CHAPTERS) {
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * TAU + c.id * 0.7;
        const r = 13 + (rngP() - 0.5) * 3;
        const x = c.bossPos.x + Math.cos(a) * r;
        const z = c.bossPos.z + Math.sin(a) * r;
        dp.position.set(x, heightAt(x, z) - 0.4, z);
        dp.rotation.set(0, rngP() * TAU, (rngP() - 0.5) * 0.06);
        dp.scale.set(1, 0.9 + rngP() * 0.35, 1);
        dp.updateMatrix();
        pillars.setMatrixAt(pi++, dp.matrix);
        this.pillars.push({ x, z, r: 1.0 });
      }
    }
    pillars.count = pi;
    pillars.castShadow = this.quality !== 'low';
    this.root.add(pillars);

    // 出生点石环
    const hub = new THREE.Mesh(
      new THREE.TorusGeometry(3.4, 0.06, 6, 48),
      new THREE.MeshToonMaterial({ color: 0x6a6258, gradientMap: gradientMap(3) }),
    );
    hub.rotation.x = -Math.PI / 2;
    hub.position.set(0, heightAt(0, 6) + 0.06, 6);
    this.root.add(hub);

    // 传送锚点
    const wpDefs = [{ id: 'wp_center', chapter: 1, x: 0, z: 2, color: '#8fe3ff' }];
    for (const c of CHAPTERS) wpDefs.push({ id: `wp_c${c.id}`, chapter: c.id, x: c.waypoint.x, z: c.waypoint.z, color: c.color });
    for (const w of wpDefs) {
      const g = new THREE.Group();
      const y = heightAt(w.x, w.z);
      g.position.set(w.x, y, w.z);
      const col = new THREE.Color(w.color);
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.34, 0),
        new THREE.MeshBasicMaterial({ color: col }),
      );
      crystal.position.y = 1.35;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.72, 0.045, 6, 32),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75 }),
      );
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(w.color), color: col, transparent: true, opacity: 0.24,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      glow.scale.set(1.25, 1.25, 1); glow.position.y = 1.35;
      g.add(crystal, ring, glow);
      g.userData = { crystal, ring, glow, baseY: y };
      this.root.add(g);
      this.waypoints.push(g);
      this.interactables.push({ id: w.id, kind: 'waypoint', chapter: w.chapter, x: w.x, z: w.z, r: 2.6, label: `传送锚点 · ${w.chapter ? CHAPTER_BY_ID[w.chapter].name : '回响原野'}`, active: true });
    }

    // 方碑
    for (const c of CHAPTERS) {
      c.monuments.forEach((m, i) => {
        const y = heightAt(m.x, m.z);
        const g = new THREE.Group();
        g.position.set(m.x, y, m.z);
        const col = new THREE.Color(c.color);
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.34, 0.52, 2.1, 6),
          new THREE.MeshToonMaterial({ color: 0x6a6258, gradientMap: gradientMap(3) }),
        );
        pillar.position.y = 1.05; pillar.castShadow = true;
        const rune = new THREE.Mesh(
          new THREE.PlaneGeometry(0.6, 1.0),
          new THREE.MeshBasicMaterial({ map: runeTexture(c.color), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        );
        rune.position.set(0, 1.15, 0.36);
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.2, 0.035, 5, 28),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3 }),
        );
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
        g.add(pillar, rune, ring);
        g.userData = { rune, ring, col, phase: i * 1.7 };
        this.root.add(g);
        this.monuments.push(g);
        this.interactables.push({ id: `${c.key}_mon_${i + 1}`, kind: 'monument', chapter: c.id, x: m.x, z: m.z, r: 2.4, label: `元素方碑 · ${c.name}`, active: true });
      });
    }

    // 宝箱（InstancedMesh）
    const chests = [];
    for (const c of CHAPTERS) c.chests.forEach((p, i) => {
      const id = `${c.key}_chest_${i + 1}`;
      chests.push({ id, chapter: c.id, x: p.x, z: p.z });
      this.interactables.push({ id, kind: 'chest', chapter: c.id, x: p.x, z: p.z, r: 2.2, label: '宝箱', active: true });
    });
    this.chestEntries = chests;
    const bodyGeo = new THREE.BoxGeometry(0.66, 0.42, 0.46);
    const lidGeo = new THREE.BoxGeometry(0.7, 0.12, 0.5);
    const chestMat = new THREE.MeshToonMaterial({ color: 0xb48a4a, gradientMap: gradientMap(3) });
    const lidMat = new THREE.MeshToonMaterial({ color: 0x8a5a34, gradientMap: gradientMap(3) });
    this.chestBody = new THREE.InstancedMesh(bodyGeo, chestMat, chests.length);
    this.chestLid = new THREE.InstancedMesh(lidGeo, lidMat, chests.length);
    this.chestBody.castShadow = this.chestLid.castShadow = this.quality !== 'low';
    this.chestBody.frustumCulled = false; this.chestLid.frustumCulled = false;
    this.refreshChests(true);
    this.root.add(this.chestBody, this.chestLid);

    // Boss 祭坛
    for (const c of CHAPTERS) {
      const p = c.bossPos;
      const y = heightAt(p.x, p.z);
      const g = new THREE.Group();
      g.position.set(p.x, y, p.z);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(4.2, 0.09, 6, 56),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(c.color), transparent: true, opacity: 0.4 }),
      );
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08;
      const obelisk = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 2.8, 0.7),
        new THREE.MeshToonMaterial({ color: 0x5a544e, gradientMap: gradientMap(3) }),
      );
      obelisk.position.y = 1.4; obelisk.castShadow = true;
      g.add(ring, obelisk);
      g.userData = { ring, phase: c.id };
      this.root.add(g);
      this.altars.push(g);
      this.interactables.push({ id: `${c.key}_boss_altar`, kind: 'boss', chapter: c.id, x: p.x, z: p.z, r: 5.0, label: `碑座 · ${c.boss.name}`, active: true });
    }

    // NPC（只显示当前章）
    for (const c of CHAPTERS) {
      const list = [];
      c.npcs.forEach((npc, i) => {
        let base = i === 0 ? c.waypoint : { x: c.waypoint.x + (i === 1 ? 4.5 : -4.5), z: c.waypoint.z + (i === 1 ? 3.5 : 2.5) };
        for (const q of QUESTS) {
          if (q.chapter !== c.id) continue;
          const st = q.steps.find(x => x.type === 'talk' && x.target === npc.id);
          if (st && st.marker) { base = st.marker; break; }
        }
        const g = this.makeNPC(npc, base.x, base.z);
        g.visible = false;
        this.root.add(g);
        list.push(g);
        g.userData.npcId = npc.id;
        this.npcById[npc.id] = g;
        this.interactables.push({ id: npc.id, kind: 'npc', chapter: c.id, x: base.x, z: base.z, r: 2.8, label: `${npc.name} · ${npc.title}`, active: true, npc });
      });
      this.npcGroups[c.id] = list;
    }
    // 引导者「墨」在出生点
    const guide = { id: 'guide', name: '墨', title: '引导者', color: '#d8c8a8' };
    const g = this.makeNPC(guide, 3.2, 2.0);
    this.root.add(g);
    this.npcGroups.guide = [g];
    this.interactables.push({ id: 'guide', kind: 'npc', chapter: 0, x: 3.2, z: 2.0, r: 3.0, label: '墨 · 引导者', active: true, npc: guide });
  }

  makeNPC(npc, x, z) {
    const g = new THREE.Group();
    const y = heightAt(x, z);
    g.position.set(x, y, z);
    const col = new THREE.Color(npc.color || '#c8b8a0');
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.22, 0.68, 4, 8),
      new THREE.MeshToonMaterial({ color: col.clone().multiplyScalar(0.7), gradientMap: gradientMap(3) }),
    );
    body.position.y = 0.72; body.castShadow = true;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 12, 10),
      new THREE.MeshToonMaterial({ color: 0xf0d2bc, gradientMap: gradientMap(3) }),
    );
    head.position.y = 1.42;
    const mark = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: col }),
    );
    mark.position.y = 1.95;
    g.add(body, head, mark);
    g.userData = { mark, baseY: y, phase: Math.random() * TAU };
    return g;
  }

  refreshChests(force = false) {
    const opened = new Set(state.world.chests);
    if (!force && this._chestSig === opened.size) return;
    this._chestSig = opened.size;
    const d = new THREE.Object3D();
    this.chestEntries.forEach((c, i) => {
      const y = Math.max(heightAt(c.x, c.z), WATER_LEVEL + 0.1);
      const open = opened.has(c.id);
      d.position.set(c.x, y + 0.22, c.z);
      d.rotation.set(0, (i * 2.399) % TAU, 0);
      d.scale.setScalar(open ? 0.0001 : 1);
      d.updateMatrix();
      this.chestBody.setMatrixAt(i, d.matrix);
      d.position.y = y + 0.47;
      if (open) d.rotation.x = -1.2;
      d.updateMatrix();
      this.chestLid.setMatrixAt(i, d.matrix);
    });
    this.chestBody.instanceMatrix.needsUpdate = true;
    this.chestLid.instanceMatrix.needsUpdate = true;
  }

  buildWeather() {
    const N = 700;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    this.weatherData = [];
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 1] = Math.random() * 22;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 34;
      this.weatherData.push({ vy: 0, drift: 0 });
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xbfe8ff, size: 0.09, transparent: true, opacity: 0.65, depthWrite: false });
    this.weather = new THREE.Points(geo, mat);
    this.weather.frustumCulled = false;
    this.root.add(this.weather);
    this.weatherType = 'wind';
    this.weatherMat = mat;
  }

  setWeather(type) {
    this.weatherType = type;
    if (!this.weatherMat) return;
    const map = {
      rain: { color: 0x9fd4ff, size: 0.075, opacity: 0.55 },
      snow: { color: 0xffffff, size: 0.16, opacity: 0.8 },
      ash: { color: 0xffb08a, size: 0.11, opacity: 0.55 },
      dust: { color: 0xe8d0a0, size: 0.14, opacity: 0.4 },
      wind: { color: 0xcfe8d8, size: 0.07, opacity: 0.3 },
    };
    const m = map[type] || map.wind;
    this.weatherMat.color.setHex(m.color);
    this.weatherMat.size = m.size;
    this.weatherMat.opacity = m.opacity;
    const N = this.weather ? this.weather.geometry.attributes.position.count : 0;
    for (let i = 0; i < N; i++) {
      const w = this.weatherData[i];
      w.vy = type === 'rain' ? 18 + Math.random() * 6 : type === 'snow' ? 1.4 + Math.random() : type === 'ash' ? 0.9 + Math.random() * 0.8 : type === 'dust' ? 2.2 : 1.2;
      w.drift = type === 'wind' ? 4.5 : type === 'rain' ? 1.2 : type === 'dust' ? 3.0 : 0.4;
    }
  }

  setChapter(id, force = false) {
    if (!force && this.chapter === id) return;
    this.chapter = id;
    const c = CHAPTER_BY_ID[id] || CHAPTERS[0];
    for (const [k, list] of Object.entries(this.npcGroups)) {
      if (k === 'guide') continue;
      for (const g of list) g.visible = +k === id;
    }
    this.targetSky.top.set(c.sky || '#8fc8e8');
    this.targetSky.bottom.set(c.fog || '#d8e8e0');
    this.targetSky.sun.set(c.sun || '#fff2d0');
    this.targetSky.fog.set(c.fog || '#cfe6e2');
    this.setWeather(c.weather || 'wind');
    if (this.waterUniforms) {
      this.waterUniforms.uDeep.value.set(id === 4 ? '#5a3a30' : '#2a6f86');
    }
    if (this.scene.fog) this.scene.fog.density = this.quality === 'low' ? 0.011 : this.quality === 'medium' ? 0.008 : 0.0055;
  }

  setQuality(q) {
    this.quality = q;
    if (this.grass) this.grass.count = Math.min(this.grass.instanceMatrix.count, q === 'low' ? 3200 : q === 'medium' ? 5600 : this.grass.instanceMatrix.count);
    if (this.scene.fog) this.scene.fog.density = q === 'low' ? 0.012 : q === 'medium' ? 0.0085 : 0.0055;
    this.refreshChests(true);
  }

  update(dt, camera, player) {
    this.time += dt;
    if (this.grass && this.grass.material.userData.shader) {
      const sh = this.grass.material.userData.shader;
      sh.uniforms.uTime.value = this.time;
      if (player) sh.uniforms.uPlayer.value.set(player.x, player.y, player.z);
    }
    if (this.waterUniforms) {
      this.waterUniforms.uTime.value = this.time;
      this.water.visible = true;
    }
    // 天空跟随相机
    if (camera) {
      this.sky.position.copy(camera.position);
      this.skyUniforms.uSunDir.value.set(0.35, 0.6, 0.55).normalize();
    }
    // 颜色过渡
    const k = 1 - Math.exp(-0.8 * dt);
    this.curSky.top.lerp(this.targetSky.top, k);
    this.curSky.bottom.lerp(this.targetSky.bottom, k);
    this.curSky.sun.lerp(this.targetSky.sun, k);
    this.curSky.fog.lerp(this.targetSky.fog, k);
    this.skyUniforms.uTop.value.copy(this.curSky.top);
    this.skyUniforms.uBottom.value.copy(this.curSky.bottom);
    this.skyUniforms.uSun.value.copy(this.curSky.sun);
    if (this.scene.fog) this.scene.fog.color.copy(this.curSky.fog);

    // 云漂移
    if (this.clouds) {
      const d = new THREE.Object3D();
      for (let i = 0; i < this.cloudData.length; i++) {
        const c = this.cloudData[i];
        c.x += c.speed * dt;
        if (c.x > 380) c.x = -380;
        d.position.set(c.x, c.y, c.z);
        d.rotation.y = c.rot + this.time * 0.004;
        d.scale.set(c.sx, c.sy, c.sz);
        d.updateMatrix();
        this.clouds.setMatrixAt(i, d.matrix);
      }
      this.clouds.instanceMatrix.needsUpdate = true;
    }
    // 水晶 / 方碑 / NPC
    for (const w of this.waypoints) {
      w.userData.crystal.rotation.y += dt * 1.4;
      w.userData.crystal.position.y = w.userData.baseY + 1.35 + Math.sin(this.time * 2 + w.position.x) * 0.12;
      w.userData.glow.position.y = w.userData.crystal.position.y;
    }
    for (const m of this.monuments) {
      const lit = state.world.monuments.includes(m.userData.id);
      m.userData.rune.material.opacity = lit ? 0.95 : 0.5 + Math.sin(this.time * 1.6 + m.userData.phase) * 0.08;
      m.userData.ring.material.opacity = lit ? 0.8 : 0.28;
      m.userData.rune.rotation.y = Math.sin(this.time * 0.6 + m.userData.phase) * 0.18;
      m.userData.ring.rotation.z += dt * 0.2;
    }
    for (const list of Object.values(this.npcGroups)) {
      for (const g of list) {
        g.userData.mark.rotation.y += dt * 1.8;
        g.userData.mark.position.y = 1.95 + Math.sin(this.time * 2 + g.userData.phase) * 0.08;
      }
    }
    for (const a of this.altars) {
      a.userData.ring.rotation.z += dt * 0.15;
      a.userData.ring.material.opacity = 0.28 + Math.sin(this.time * 1.2 + a.userData.phase) * 0.12;
    }
    // 天气粒子
    if (this.weather && player) {
      const pos = this.weather.geometry.attributes.position;
      const arr = pos.array;
      const N = pos.count;
      const wt = this.weatherType;
      for (let i = 0; i < N; i++) {
        const w = this.weatherData[i];
        arr[i * 3 + 1] -= w.vy * dt;
        arr[i * 3] += w.drift * dt;
        if (wt === 'snow') arr[i * 3] += Math.sin(this.time * 2 + i) * 0.4 * dt;
        const rx = arr[i * 3] - (player.x - 17), rz = arr[i * 3 + 2] - (player.z - 17);
        if (arr[i * 3 + 1] < player.y - 2 || rx < 0 || rx > 34 || rz < 0 || rz > 34) {
          arr[i * 3] = player.x + (Math.random() - 0.5) * 34;
          arr[i * 3 + 1] = player.y + 14 + Math.random() * 10;
          arr[i * 3 + 2] = player.z + (Math.random() - 0.5) * 34;
        }
      }
      pos.needsUpdate = true;
      this.weather.visible = true;
    }
    this.refreshChests();
  }

  syncQuestNPC(q, step) {
    if (!q || !step || step.type !== 'talk' || !step.marker) return;
    const g = this.npcById[step.target];
    if (!g || !g.visible) return;
    const key = `${step.target}:${step.marker.x}:${step.marker.z}`;
    if (this._npcKey === key) return;
    this._npcKey = key;
    const y = heightAt(step.marker.x, step.marker.z);
    g.position.set(step.marker.x, y, step.marker.z);
    const it = this.interactables.find(i => i.kind === 'npc' && i.id === step.target);
    if (it) { it.x = step.marker.x; it.z = step.marker.z; }
  }

  nearestInteractable(x, z, maxR = 3.2) {
    let best = null, bd = maxR * maxR;
    for (const it of this.interactables) {
      if (!this.isActive(it)) continue;
      const d = (it.x - x) ** 2 + (it.z - z) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  isActive(it) {
    if (it.kind === 'chest') return !state.world.chests.includes(it.id);
    if (it.kind === 'monument') return !state.world.monuments.includes(it.id);
    if (it.kind === 'boss') return !state.world.bosses.includes(it.chapter);
    return true;
  }
  setMonumentLit(id, lit) {
    // 方碑点亮视觉
    const idx = this.interactables.findIndex(i => i.id === id);
    if (idx < 0) return;
    const it = this.interactables[idx];
    const c = CHAPTER_BY_ID[it.chapter];
    const m = this.monuments.find(g => Math.abs(g.position.x - it.x) < 0.01 && Math.abs(g.position.z - it.z) < 0.01);
    if (m) {
      m.userData.rune.material.opacity = lit ? 1.0 : 0.55;
      m.userData.ring.material.opacity = lit ? 0.85 : 0.3;
    }
  }
  dispose() {
    this.scene.remove(this.root);
    this.root.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }
}
