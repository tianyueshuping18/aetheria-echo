// Aetheria Echo — Three.js 渲染层：卡通材质 / 描边 / 边缘光 / 角色 rig / VFX / 相机
import * as THREE from 'three';
import { CHAR_BY_ID, ELEMENTS } from './data.js';
import { bus, clamp, damp, dampAngle, lerp, TAU } from './util.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function rampTexture(steps = 4) {
  const data = new Uint8Array(steps * 4);
  const vals = [80, 140, 208, 255];
  for (let i = 0; i < steps; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = vals[i];
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function faceTexture(def, closed = false) {
  const male = def.gender === 'male';
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 160);
  const eye = def.eye || '#ffb08a';
  const line = '#2a1e22';
  const skin = def.skin || '#f3d3bd';
  const bg = g.createLinearGradient(0, 0, 0, 160);
  bg.addColorStop(0, skin); bg.addColorStop(1, new THREE.Color(skin).multiplyScalar(0.92).getStyle());
  g.save();
  g.beginPath(); g.ellipse(256, 80, 252, 78, 0, 0, TAU); g.clip();
  g.fillStyle = bg; g.fillRect(0, 0, 512, 160);
  // 眼白
  for (const cx of [150, 362]) {
    if (closed) {
      g.strokeStyle = line; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx - 52, 88); g.quadraticCurveTo(cx, 101, cx + 52, 88); g.stroke();
      continue;
    }
    g.fillStyle = '#fff8f2';
    g.beginPath(); g.ellipse(cx, 86, 68, 36, 0, 0, TAU); g.fill();
    // 虹膜
    const grd = g.createLinearGradient(cx, 52, cx, 118);
    grd.addColorStop(0, eye); grd.addColorStop(1, '#5a3a4a');
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(cx, 88, 33, 29, 0, 0, TAU); g.fill();
    g.fillStyle = '#1a1018';
    g.beginPath(); g.ellipse(cx, 88, 14, 21, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.beginPath(); g.ellipse(cx - 12, 76, 8, 10, -0.4, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(cx + 11, 102, 5, 6, 0.3, 0, TAU); g.fill();
    // 上眼线
    g.strokeStyle = line; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.ellipse(cx, 86, 68, 36, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    // 下眼线
    g.lineWidth = 3;
    g.beginPath(); g.ellipse(cx, 89, 63, 32, 0, Math.PI * 0.16, Math.PI * 0.84); g.stroke();
    // 眉
    g.strokeStyle = male ? '#3a2a24' : '#4a3038'; g.lineWidth = male ? 7 : 5;
    g.beginPath(); if (male) { g.moveTo(cx - 46, 40); g.quadraticCurveTo(cx, 30, cx + 44, 40); } else { g.moveTo(cx - 44, 38); g.quadraticCurveTo(cx, 24, cx + 42, 36); } g.stroke();
  }
  // 鼻
  g.strokeStyle = 'rgba(120,80,80,.55)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(256, 104); g.lineTo(250, 114); g.stroke();
  // 嘴
  g.strokeStyle = male ? '#8a4a4a' : '#9a5a62'; g.lineWidth = male ? 3.2 : 2.8;
  g.beginPath(); g.moveTo(244, 134); g.quadraticCurveTo(256, male ? 136 : 139, 268, 134); g.stroke();
  // 腮红（男性更淡）
  for (const cx of [100, 412]) {
    const rg = g.createRadialGradient(cx, 118, 2, cx, 118, 36);
    rg.addColorStop(0, male ? 'rgba(255,140,140,.08)' : 'rgba(255,140,140,.32)'); rg.addColorStop(1, 'rgba(255,140,140,0)');
    g.fillStyle = rg; g.fillRect(cx - 40, 80, 80, 76);
  }
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

function slashTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 128);
  const grd = g.createLinearGradient(0, 0, 256, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.35, 'rgba(255,255,255,.95)');
  grd.addColorStop(0.6, 'rgba(255,255,255,.7)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.strokeStyle = grd; g.lineWidth = 26; g.lineCap = 'round';
  g.beginPath(); g.moveTo(20, 100); g.quadraticCurveTo(130, 4, 240, 72); g.stroke();
  g.lineWidth = 8; g.strokeStyle = 'rgba(255,255,255,.9)';
  g.beginPath(); g.moveTo(30, 96); g.quadraticCurveTo(130, 14, 232, 70); g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 1, 64, 64, 62);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.3, 'rgba(255,255,255,.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function outlineColor(hex) {
  const c = new THREE.Color(hex).multiplyScalar(0.2);
  c.lerp(new THREE.Color('#0E0A16'), 0.6);
  return c;
}

export class CharacterRig {
  constructor(def, shared, opts = {}) {
    this.gender = def.gender === 'male' ? 'male' : 'female';
    if (def.id === 'traveler') {
      def = this.gender === 'male'
        ? { ...def, color: '#3a4560', accent: '#e8c67a', hair: '#2a2420', skin: '#efcfb8' }
        : { ...def, color: '#45405e', accent: '#8fd8ff', hair: '#3a2e28', skin: '#f3d3bd' };
    }
    this.def = def;
    this.shared = shared;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.t = Math.random() * 10;
    this.walkPhase = 0;
    this.parts = [];
    this.outlines = [];
    this.mats = [];
    this.weaponType = def.weapon;
    this.glider = null;
    this.build();
    this.root.scale.setScalar((opts.scale || 1) * (this.gender === 'male' ? 1.035 : 1));
  }

  makeMat(color, opts = {}) {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: this.shared.ramp, ...opts });
    const rim = new THREE.Color(this.def.accent || '#ffffff');
    m.onBeforeCompile = shader => {
      shader.uniforms.uRimColor = { value: rim };
      shader.uniforms.uRimStrength = { value: opts.rim ?? 0.55 };
      shader.fragmentShader = 'uniform vec3 uRimColor; uniform float uRimStrength;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
        float rimF = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
        gl_FragColor.rgb += uRimColor * rimF * uRimStrength;`);
    };
    this.mats.push(m);
    return m;
  }
  outlineMat(color) {
    const c = outlineColor(color);
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uColor: { value: c }, uRes: this.shared.outlineRes, uPixel: { value: 2.0 } },
      vertexShader: `uniform float uRes; uniform float uPixel;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          vec3 n = normalize(normalMatrix * normal);
          float w = uPixel * max(0.35, -mv.z) * 2.0 * 0.52 / max(uRes, 200.0);
          mv.xyz += n * w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor,1.0); }`,
    });
  }

  add(geo, color, parent, pos = [0, 0, 0], opts = {}) {
    const mat = this.makeMat(color, opts.mat || {});
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    if (opts.rot) mesh.rotation.set(...opts.rot);
    if (opts.scale) mesh.scale.set(...opts.scale);
    mesh.castShadow = opts.shadow !== false;
    parent.add(mesh);
    if (opts.outline !== false && !opts.mat?.flatShading) {
      const o = new THREE.Mesh(geo, this.outlineMat(color));
      o.position.copy(mesh.position);
      o.rotation.copy(mesh.rotation);
      o.scale.copy(mesh.scale).multiplyScalar(1.012);
      o.castShadow = false;
      parent.add(o);
      this.outlines.push(o);
    }
    this.parts.push(mesh);
    return mesh;
  }

  build() {
    const d = this.def;
    const male = this.gender === 'male';
    const skin = d.skin || '#f3d3bd';
    const hair = d.hair || '#2a2028';
    const cloth = d.color || '#2a2028';
    const accent = d.accent || '#ff6b4a';
    const dark = new THREE.Color(cloth).multiplyScalar(0.6);
    const metal = '#c8c2b8';

    this.hips = new THREE.Group(); this.hips.position.y = 0.9; this.body.add(this.hips);
    this.add(new THREE.CylinderGeometry(male ? 0.165 : 0.15, male ? 0.185 : 0.17, 0.18, 8), dark, this.hips, [0, 0, 0], { outline: false });
    this.spine = new THREE.Group(); this.spine.position.y = 0.08; this.hips.add(this.spine);
    this.add(new THREE.CylinderGeometry(male ? 0.195 : 0.175, male ? 0.155 : 0.14, 0.30, 8), cloth, this.spine, [0, 0.13, 0]);
    this.chest = new THREE.Group(); this.chest.position.y = 0.15; this.spine.add(this.chest);
    // 领口 / 腰带
    this.add(new THREE.CylinderGeometry(0.11, 0.15, 0.08, 8), accent, this.chest, [0, 0.29, 0], { outline: false });
    for (const side of [-1, 1]) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.24, 0.012), this.makeMat(accent));
      trim.position.set(0.075 * side, 0.16, 0.198); trim.rotation.z = 0.32 * side; this.chest.add(trim); this.parts.push(trim);
    }
    this.add(new THREE.CylinderGeometry(0.14, 0.14, 0.045, 8), accent, this.spine, [0, -0.02, 0], { outline: false });
    if (d.id === 'traveler') {
      const em = new THREE.Mesh(new THREE.OctahedronGeometry(0.035, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(accent) }));
      em.position.set(0, 0.20, 0.204); this.chest.add(em); this.parts.push(em);
    }
    if (!male) {
      const coat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.23, 0.30, 8, 1, true),
        this.makeMat(new THREE.Color(accent).multiplyScalar(0.42), { side: THREE.DoubleSide }),
      );
      coat.position.y = -0.10; coat.castShadow = true; this.hips.add(coat); this.parts.push(coat);
      const hem = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.012, 4, 20), this.makeMat(accent));
      hem.rotation.x = Math.PI / 2; hem.position.y = -0.245; this.hips.add(hem); this.parts.push(hem);
    } else {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.28, 0.035), this.makeMat(new THREE.Color(accent).multiplyScalar(0.45)));
      flap.position.set(0, -0.14, -0.15); flap.rotation.x = 0.18; flap.castShadow = true; this.hips.add(flap); this.parts.push(flap);
    }

    // 手臂
    const arm = (side) => {
      const sx = side === 'L' ? -1 : 1;
      const sh = new THREE.Group(); sh.position.set((male ? 0.195 : 0.175) * sx, 0.23, 0); this.chest.add(sh);
      this.add(new THREE.CylinderGeometry(male ? 0.062 : 0.056, male ? 0.053 : 0.048, 0.26, 6), cloth, sh, [0, -0.13, 0]);
      const el = new THREE.Group(); el.position.y = -0.26; sh.add(el);
      this.add(new THREE.CylinderGeometry(0.048, 0.039, 0.24, 6), skin, el, [0, -0.12, 0]);
      const hand = new THREE.Group(); hand.position.y = -0.24; el.add(hand);
      this.add(new THREE.SphereGeometry(0.05, 8, 6), new THREE.Color(accent).multiplyScalar(0.5), hand, [0, -0.01, 0], { outline: false });
      return { sh, el, hand };
    };
    this.armL = arm('L'); this.armR = arm('R');
    this.armL.sh.rotation.z = 0.10; this.armR.sh.rotation.z = -0.10;
    for (const ss of [this.armL.sh, this.armR.sh]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(male ? 0.09 : 0.072, 10, 8), this.makeMat(new THREE.Color(accent).multiplyScalar(0.8)));
      pad.scale.set(1, 0.55, 1); pad.position.y = 0.01; pad.castShadow = true; ss.add(pad); this.parts.push(pad);
    }

    // 腿
    const leg = (side) => {
      const sx = side === 'L' ? -1 : 1;
      const hip = new THREE.Group(); hip.position.set(0.085 * sx, -0.01, 0); this.hips.add(hip);
      this.add(new THREE.CylinderGeometry(male ? 0.082 : 0.075, male ? 0.068 : 0.062, 0.42, 6), dark, hip, [0, -0.21, 0]);
      const knee = new THREE.Group(); knee.position.y = -0.42; hip.add(knee);
      this.add(new THREE.CylinderGeometry(male ? 0.066 : 0.06, male ? 0.055 : 0.05, 0.38, 6), cloth, knee, [0, -0.19, 0]);
      const foot = new THREE.Group(); foot.position.y = -0.38; knee.add(foot);
      this.add(new THREE.BoxGeometry(0.09, 0.07, 0.17), dark, foot, [0, -0.02, 0.04], { outline: false });
      this.add(new THREE.CylinderGeometry(0.062, 0.062, 0.045, 6), accent, knee, [0, -0.34, 0], { outline: false });
      return { hip, knee, foot };
    };
    this.legL = leg('L'); this.legR = leg('R');

    // 头
    this.neck = new THREE.Group(); this.neck.position.y = 0.30; this.chest.add(this.neck);
    this.add(new THREE.CylinderGeometry(0.035, 0.04, 0.07, 6), skin, this.neck, [0, 0.02, 0], { outline: false });
    this.head = new THREE.Group(); this.head.position.y = 0.12; this.neck.add(this.head);
    this.add(new THREE.SphereGeometry(0.135, 20, 16), skin, this.head, [0, 0, 0]);
    // 发
    const hairCap = this.add(new THREE.SphereGeometry(0.147, 18, 12, 0, TAU, 0, male ? 2.15 : 1.95), hair, this.head, [0, 0.015, -0.004], { outline: false });
    hairCap.scale.set(1, 0.96, 1.02);
    for (let i = 0; i < 3; i++) {
      const tuft = this.add(new THREE.SphereGeometry(0.055, 8, 6), hair, this.head, [-0.075 + i * 0.075, 0.075, 0.104], { outline: false });
      tuft.scale.set(male ? 1.05 : 1.25, male ? 0.42 : 0.55, 0.55);
      tuft.rotation.z = i === 0 ? 0.25 : i === 2 ? -0.25 : 0;
    }
    if (male) {
      const back = this.add(new THREE.SphereGeometry(0.13, 10, 8), hair, this.head, [0, 0.01, -0.025], { outline: false });
      back.scale.set(1.02, 0.8, 0.9);
    }
    // 侧发
    this.add(new THREE.CapsuleGeometry(0.026, 0.16, 3, 6), hair, this.head, [-0.115, -0.055, 0.01], { rot: [0, 0, 0.1], outline: false });
    this.add(new THREE.CapsuleGeometry(0.026, 0.16, 3, 6), hair, this.head, [0.115, -0.055, 0.01], { rot: [0, 0, -0.1], outline: false });
    // 马尾
    this.tail = new THREE.Group(); this.tail.position.set(0, 0.06, -0.11); this.head.add(this.tail);
    this.tail.visible = !male;
    for (let i = 0; i < 3; i++) {
      this.add(new THREE.CapsuleGeometry(0.042 - i * 0.008, 0.16, 3, 6), hair, this.tail, [0, -0.08 - i * 0.14, -0.03 - i * 0.045], { rot: [0.25, 0, 0], outline: false });
    }
    // 脸
    const faceOpen = faceTexture(d, false);
    const faceClosed = faceTexture(d, true);
    this.faceOpen = faceOpen; this.faceClosed = faceClosed;
    this.blinkTimer = 2 + Math.random() * 3; this.blinkT = 0;
    const faceMat = new THREE.MeshBasicMaterial({ map: faceOpen, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.095), faceMat);
    face.position.set(0, 0.002, 0.153);
    this.head.add(face);
    this.face = face;

    // 披风 / 围巾
    this.cape = new THREE.Group(); this.cape.position.set(0, 0.25, -0.10); this.chest.add(this.cape);
    const capeGeo = new THREE.PlaneGeometry(0.34, 0.52, 2, 3);
    const capeMesh = new THREE.Mesh(capeGeo, this.makeMat(new THREE.Color(accent).multiplyScalar(0.55), { side: THREE.DoubleSide }));
    capeMesh.position.y = -0.24; capeMesh.rotation.x = 0.14; capeMesh.castShadow = true;
    this.cape.add(capeMesh);
    this.parts.push(capeMesh);

    // 风之翼
    this.buildGlider(accent);

    // 武器
    this.buildWeapon(d, metal, accent);
  }

  buildGlider(accent) {
    this.glider = new THREE.Group();
    this.glider.position.set(0, 0.25, -0.12);
    this.glider.visible = false;
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent), transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false });
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      0, 0, 0, -1.05, 0.08, -0.35, -0.55, -0.6, -0.1,
      0, 0, 0, 1.05, 0.08, -0.35, 0.55, -0.6, -0.1,
    ]), 3));
    const wings = new THREE.Mesh(shape, mat);
    this.glider.add(wings);
    this.chest.add(this.glider);
  }

  buildWeapon(d, metal, accent) {
    this.weapon = new THREE.Group();
    this.armR.hand.add(this.weapon);
    this.weapon.position.y = -0.02;
    this.weapon.rotation.x = 2.5;
    const type = d.weapon;
    const add = (geo, color, pos, rot) => {
      const m = new THREE.Mesh(geo, this.makeMat(color));
      m.position.set(...pos); if (rot) m.rotation.set(...rot); m.castShadow = true;
      this.weapon.add(m); this.parts.push(m);
      return m;
    };
    if (type === 'sword' || type === 'claymore') {
      const wide = type === 'claymore' ? 0.13 : 0.055;
      add(new THREE.BoxGeometry(wide, type === 'claymore' ? 0.95 : 0.78, 0.022), metal, [0, 0.4, 0]);
      add(new THREE.BoxGeometry(wide + 0.09, 0.035, 0.05), accent, [0, 0.02, 0]);
      add(new THREE.CylinderGeometry(0.018, 0.02, 0.16, 6), '#3a2a24', [0, -0.1, 0]);
      this.weaponGlow = add(new THREE.BoxGeometry(wide * 0.45, type === 'claymore' ? 0.9 : 0.72, 0.026), accent, [0, 0.4, 0.002]);
      this.weaponGlow.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    } else if (type === 'polearm') {
      add(new THREE.CylinderGeometry(0.018, 0.018, 1.55, 6), '#4a3428', [0, 0.35, 0]);
      add(new THREE.ConeGeometry(0.055, 0.26, 4), metal, [0, 1.18, 0]);
      add(new THREE.TorusGeometry(0.05, 0.012, 4, 12), accent, [0, 1.02, 0], [Math.PI / 2, 0, 0]);
    } else if (type === 'bow') {
      add(new THREE.TorusGeometry(0.36, 0.017, 4, 16, Math.PI * 1.1), '#6a4a34', [0, 0.18, 0], [0, 0, Math.PI * 0.45]);
      add(new THREE.CylinderGeometry(0.006, 0.006, 0.68, 4), '#e8e0d0', [0, 0.18, 0], [0, 0, 0]);
      this.weapon.rotation.x = 1.4;
    } else {
      const orb = add(new THREE.IcosahedronGeometry(0.11, 1), accent, [0, 0.08, 0]);
      orb.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent), transparent: true, opacity: 0.85 });
      add(new THREE.TorusGeometry(0.15, 0.012, 4, 16), metal, [0, 0.08, 0], [Math.PI / 2, 0, 0]);
      this.weapon.rotation.x = 0;
    }
  }

  update(dt, s) {
    if (!s) return;
    this.t += dt;
    const t = this.t;
    const state = s.state || 'idle';
    const speed = s.speed || 0;
    this.walkPhase += dt * (4.5 + speed * 1.1);
    let torsoX = 0, torsoY = 0, headX = 0, headY = 0;
    let armLX = 0, armLZ = 0.1, armRX = 0, armRZ = -0.1, elLX = 0, elRX = 0;
    let legLX = 0, legRX = 0, kneeLX = 0, kneeRX = 0;
    let bodyY = 0, bodyRX = 0;
    let capeX = 0.12, tailX = 0.2, tailZ = 0;
    let glider = false;
    const k = 16;
    const oneShot = state.startsWith('attack') || state === 'heavy' || state === 'skill' || state === 'burst';

    if (state === 'idle') {
      bodyY = Math.sin(t * 2.0) * 0.008;
      armLX = Math.sin(t * 2.0) * 0.03; armRX = -Math.sin(t * 2.0) * 0.03;
      elLX = -0.16; elRX = -0.16;
      headY = Math.sin(t * 0.8) * 0.06;
      torsoX = 0.02;
      capeX = 0.12 + Math.sin(t * 1.4) * 0.03;
    } else if (state === 'run' || state === 'sprint') {
      const s1 = Math.sin(this.walkPhase);
      const amp = state === 'sprint' ? 0.95 : 0.68;
      legLX = s1 * amp; legRX = -s1 * amp;
      kneeLX = Math.max(0, -s1) * 0.7; kneeRX = Math.max(0, s1) * 0.7;
      armLX = -s1 * amp * 0.8; armRX = s1 * amp * 0.8;
      elLX = -0.25 - Math.max(0, s1) * 0.4; elRX = -0.25 - Math.max(0, -s1) * 0.4;
      torsoX = state === 'sprint' ? 0.26 : 0.13;
      bodyY = Math.abs(Math.sin(this.walkPhase)) * 0.035;
      capeX = 0.3 + speed * 0.03;
      tailX = 0.5;
    } else if (state === 'jump') {
      legLX = -0.5; legRX = 0.3; kneeLX = 0.8; kneeRX = 0.5;
      armLX = -0.9; armRX = -0.9; armLZ = 0.35; armRZ = -0.35;
      torsoX = -0.12; capeX = 0.6; tailX = 0.8;
    } else if (state === 'fall') {
      legLX = -0.2; legRX = 0.15; kneeLX = 0.45; kneeRX = 0.3;
      armLX = -0.5; armRX = -0.5; armLZ = 0.55; armRZ = -0.55;
      torsoX = 0.16; capeX = 0.5; tailX = 0.7;
    } else if (state === 'glide') {
      legLX = 0.1; legRX = -0.05; kneeLX = 0.25; kneeRX = 0.2;
      armLX = -0.2; armRX = -0.2; armLZ = 1.35; armRZ = -1.35;
      torsoX = 0.18; glider = true; capeX = 0.7; tailX = 0.9;
    } else if (state === 'dodge') {
      torsoX = 0.5; bodyY = -0.08; legLX = -0.5; legRX = 0.6; kneeLX = 1.1; kneeRX = 0.4;
      armLX = 0.4; armRX = 0.4; capeX = 0.8;
    } else if (state === 'hurt') {
      torsoX = -0.28; headX = -0.2; armLZ = 0.5; armRZ = -0.5; armLX = 0.4; armRX = 0.4;
      legLX = 0.2; legRX = -0.2; capeX = 0.5;
    } else if (state === 'attack1' || state === 'attack2' || state === 'attack3') {
      const dur = 0.46;
      const p = clamp(1 - (s.attackT || 0) / dur, 0, 1);
      const swing = p < 0.45 ? -1.5 * (p / 0.45) : -1.5 + 3.1 * ((p - 0.45) / 0.55);
      torsoY = (state === 'attack2' ? 1 : -1) * (p < 0.5 ? -0.35 : 0.5);
      armRX = state === 'attack3' ? swing * 1.15 : swing;
      armRZ = state === 'attack1' ? -0.6 : -1.0;
      armLX = -0.4; armLZ = 0.4;
      torsoX = 0.18; legLX = -0.25; legRX = 0.25; kneeLX = 0.5;
      capeX = 0.4; tailX = 0.5;
    } else if (state === 'heavy') {
      const dur = 0.86;
      const p = clamp(1 - (s.attackT || 0) / dur, 0, 1);
      const up = p < 0.5 ? p / 0.5 : 1 - (p - 0.5) / 0.5;
      armRX = -2.3 * up + (p > 0.5 ? 3.4 * ((p - 0.5) / 0.5) : 0);
      armLX = -2.0 * up + (p > 0.5 ? 2.6 * ((p - 0.5) / 0.5) : 0);
      torsoX = -0.2 + (p > 0.5 ? 0.7 : 0);
      armRZ = -0.2; armLZ = 0.2;
      kneeLX = 0.4; bodyY = -0.05 * up;
      capeX = 0.6;
    } else if (state === 'skill') {
      armRX = -1.5; armLX = -1.5; armRZ = -0.25; armLZ = 0.25;
      torsoX = -0.1; headX = 0.1; capeX = 0.5; tailX = 0.6;
    } else if (state === 'burst') {
      armRX = -2.5; armLX = -2.5; armRZ = -0.5; armLZ = 0.5;
      torsoX = -0.18; headX = -0.15; capeX = 0.8; tailX = 1.0;
      bodyY = Math.sin(t * 12) * 0.01;
    } else if (state === 'dead') {
      bodyRX = -1.45; bodyY = -0.35; armLZ = 0.9; armRZ = -0.9;
      torsoX = -0.2; legLX = -0.3; legRX = 0.2;
    } else if (state === 'land') {
      bodyY = -0.12; torsoX = 0.35; kneeLX = 1.0; kneeRX = 1.0;
      legLX = -0.4; legRX = 0.4; armLX = -0.3; armRX = -0.3;
    }

    const lam = oneShot ? 30 : k;
    this.spine.rotation.x = damp(this.spine.rotation.x, torsoX, lam, dt);
    this.spine.rotation.y = damp(this.spine.rotation.y, torsoY, lam, dt);
    this.head.rotation.x = damp(this.head.rotation.x, headX, 14, dt);
    this.head.rotation.y = damp(this.head.rotation.y, headY, 10, dt);
    this.hips.position.y = damp(this.hips.position.y, 0.9 + bodyY, 18, dt);
    this.body.rotation.x = damp(this.body.rotation.x, bodyRX, 10, dt);
    this.body.position.y = damp(this.body.position.y, bodyRX ? -0.25 : 0, 8, dt);
    this.armL.sh.rotation.x = damp(this.armL.sh.rotation.x, armLX, lam, dt);
    this.armR.sh.rotation.x = damp(this.armR.sh.rotation.x, armRX, lam, dt);
    this.armL.sh.rotation.z = damp(this.armL.sh.rotation.z, armLZ, lam, dt);
    this.armR.sh.rotation.z = damp(this.armR.sh.rotation.z, armRZ, lam, dt);
    this.armL.el.rotation.x = damp(this.armL.el.rotation.x, elLX, lam, dt);
    this.armR.el.rotation.x = damp(this.armR.el.rotation.x, elRX, lam, dt);
    this.legL.hip.rotation.x = damp(this.legL.hip.rotation.x, legLX, lam, dt);
    this.legR.hip.rotation.x = damp(this.legR.hip.rotation.x, legRX, lam, dt);
    this.legL.knee.rotation.x = damp(this.legL.knee.rotation.x, kneeLX, lam, dt);
    this.legR.knee.rotation.x = damp(this.legR.knee.rotation.x, kneeRX, lam, dt);
    this.cape.rotation.x = damp(this.cape.rotation.x, capeX, 8, dt);
    this.tail.rotation.x = damp(this.tail.rotation.x, tailX, 8, dt);
    this.tail.rotation.z = damp(this.tail.rotation.z, tailZ + Math.sin(t * 2.4) * 0.08, 6, dt);
    if (this.glider) this.glider.visible = glider;
    if (this.weaponGlow) {
      this.weaponGlow.material.opacity = 0.35 + Math.sin(t * 6) * 0.12;
    }
    if (this.face) this.face.visible = state !== 'dead';
    if (this.face) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) { this.face.material.map = this.faceClosed; this.face.material.needsUpdate = true; this.blinkT = 0.12; this.blinkTimer = 2.4 + Math.random() * 3.5; }
      if (this.blinkT > 0) { this.blinkT -= dt; if (this.blinkT <= 0) { this.face.material.map = this.faceOpen; this.face.material.needsUpdate = true; } }
    }
  }

  dispose() {
    this.root.traverse(o => {
      if (o.geometry) o.geometry.dispose();
    });
    for (const m of this.mats) m.dispose();
    for (const o of this.outlines) o.material.dispose();
  }
}

export class ThreeView {
  constructor(canvas, { quality = 'high' } = {}) {
    this.canvas = canvas;
    this.quality = quality;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#cfe6e2');
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 950);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
      this.software = /swiftshader|llvmpipe|software|basic render/i.test(String(r || ''));
    } catch { this.software = false; }
    if (this.software) quality = 'low';
    this.quality = quality;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1 : 1.5));
    if (this.software) this.renderer.setPixelRatio(1);
    this.shared = {
      ramp: rampTexture(4),
      outlineRes: { value: window.innerHeight || 720 },
      glow: glowTexture(),
      slash: slashTexture(),
    };
    this.rigs = new Map();
    this.activeRig = null;
    this.remoteRig = null;
    this.enemyViews = new Map();
    this.hitEffects = [];
    this.dmgPool = [];
    this.lockRing = null;
    this.world = null;
    this.cameraRig = {
      yaw: Math.PI, pitch: 0.24, dist: 5.6, sens: 1.0,
      shakeT: 0, shakeDur: 0, shakeAmp: 0,
      lookT: 0,
      look: (dx, dy) => {
        this.cameraRig.yaw -= dx * 0.0024 * this.cameraRig.sens;
        this.cameraRig.pitch = clamp(this.cameraRig.pitch + dy * 0.0021 * this.cameraRig.sens, -0.2, 1.0);
        this.cameraRig.lookT = 1.2;
      },
      zoom: d => { this.cameraRig.dist = clamp(this.cameraRig.dist + d * 0.0016, 3.0, 10.0); },
      shake: (dur, amp) => { this.cameraRig.shakeDur = Math.max(this.cameraRig.shakeDur, dur); this.cameraRig.shakeT = Math.max(this.cameraRig.shakeT, dur); this.cameraRig.shakeAmp = Math.max(this.cameraRig.shakeAmp, amp); },
    };
    this.cameraTarget = new THREE.Vector3(0, 2, 6);
    this.camPos = new THREE.Vector3(0, 4, 0);
    this.camera.position.copy(this.camPos);
    this.buildLights();
    this.buildPools();
    this.buildUI();
    this.resize();
    this.bindEvents();
    this.lastT = performance.now();
  }

  buildLights() {
    this.scene.add(new THREE.AmbientLight(0xdfe8ff, 0.5));
    const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x5a4a42, 0.55);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff2d8, 1.05);
    this.sun.position.set(38, 62, 24);
    this.sun.castShadow = this.quality !== 'low';
    this.sun.shadow.mapSize.set(qualityMap(this.quality), qualityMap(this.quality));
    const sc = this.sun.shadow.camera;
    sc.near = 1; sc.far = 160; sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun);
    this.sun.target.position.set(0, 0, 0);
    this.scene.add(this.sun.target);
    this.fill = new THREE.DirectionalLight(0x9fc8ff, 0.25);
    this.fill.position.set(-30, 22, -28);
    this.scene.add(this.fill);
  }

  buildPools() {
    // 粒子
    const N = 700;
    const pgeo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    pgeo.setDrawRange(0, 0);
    const pmat = new THREE.PointsMaterial({ size: 0.13, map: this.shared.glow, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, alphaTest: 0.01 });
    this.particleMesh = new THREE.Points(pgeo, pmat);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    this.particles = [];
    for (let i = 0; i < N; i++) this.particles.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, r: 1, g: 1, b: 1 });
    // 斩击
    this.slashes = [];
    const slashGeo = new THREE.PlaneGeometry(2.4, 1.2);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(slashGeo, new THREE.MeshBasicMaterial({
        map: this.shared.slash, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      m.visible = false; this.scene.add(m);
      this.slashes.push({ mesh: m, life: 0, max: 1 });
    }
    // 冲击环
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.82, 1, 40);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; this.scene.add(m);
      this.rings.push({ mesh: m, life: 0, max: 1, r: 1 });
    }
    // 投射物
    const projGeo = new THREE.OctahedronGeometry(0.18, 0);
    this.projMesh = new THREE.InstancedMesh(projGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), 64);
    this.projMesh.frustumCulled = false;
    this.projMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.projMesh);
    // 区域
    const zgeo = new THREE.RingGeometry(0.9, 1, 48);
    this.zoneMesh = new THREE.InstancedMesh(zgeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }), 32);
    this.zoneMesh.frustumCulled = false;
    this.zoneMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.zoneMesh);
    // 锁定圈
    this.lockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.7, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.lockRing.rotation.x = -Math.PI / 2;
    this.lockRing.visible = false;
    this.scene.add(this.lockRing);
  }

  buildUI() {
    this.dmgLayer = document.getElementById('dmg-layer');
    if (!this.dmgLayer) {
      this.dmgLayer = document.createElement('div');
      this.dmgLayer.id = 'dmg-layer';
      document.body.appendChild(this.dmgLayer);
    }
    for (let i = 0; i < 32; i++) {
      const el = document.createElement('div');
      el.className = 'dmg-num';
      el.style.display = 'none';
      this.dmgLayer.appendChild(el);
      this.dmgPool.push({ el, life: 0, x: 0, y: 0, z: 0, vy: 0, text: '', cls: '' });
    }
  }

  bindEvents() {
    bus.on('hit', p => this.addDamage(p));
    bus.on('vfx', p => this.vfx(p.kind, p.x, p.y, p.z, p.color, p));
    bus.on('reaction', p => this.addReaction(p));
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.25 : 1.5);
    if (this.software && this.quality === 'low') dpr = 0.55;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.shared.outlineRes.value = h;
    this.viewW = w; this.viewH = h;
  }

  setPreviewLight(on, x = 0, z = 6) {
    if (!this.previewLight) {
      this.previewLight = new THREE.PointLight(0xffe6c0, 2.4, 10, 1.6);
      this.scene.add(this.previewLight);
    }
    this.previewLight.visible = !!on;
    this.previewLight.position.set(x + 0.9, 2.6, z - 2.2);
  }

  setQuality(q) {
    this.quality = q;
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    this.resize();
  }

  buildWorld(world) {
    this.world = world;
    if (world.root.parent !== this.scene) this.scene.add(world.root);
  }

  setActiveChar(def, charId) {
    const id = charId || def.id;
    let rig = this.rigs.get(id);
    if (!rig) {
      rig = new CharacterRig(def, this.shared);
      this.scene.add(rig.root);
      this.rigs.set(id, rig);
    }
    for (const [k, r] of this.rigs) r.root.visible = k === id || k.startsWith('remote_');
    this.activeRig = rig;
    this.activeId = id;
  }

  rebuildChar(id) {
    const rig = this.rigs.get(id);
    if (rig) {
      this.scene.remove(rig.root);
      rig.dispose();
      this.rigs.delete(id);
    }
    if (this.activeId === id) {
      const def = CHAR_BY_ID[id];
      if (def) this.setActiveChar(def, id);
    }
  }

  setRemoteChar(def, charId) {
    const id = 'remote_' + (charId || def.id);
    let rig = this.rigs.get(id);
    if (!rig) {
      rig = new CharacterRig(def, this.shared, { scale: 1 });
      this.scene.add(rig.root);
      this.rigs.set(id, rig);
    }
    this.remoteRig = rig;
    rig.root.visible = true;
  }
  removeRemote() {
    if (this.remoteRig) { this.remoteRig.root.visible = false; this.remoteRig = null; this.remoteState = null; }
  }
  syncRemote(payload) {
    if (!payload) return;
    const id = payload.charId || 'jin';
    if (!this.remoteRig || this.remoteId !== id) {
      const def = CHAR_BY_ID[id];
      if (!def) return;
      this.setRemoteChar(def, id);
      this.remoteId = id;
    }
    this.remoteState = {
      state: payload.state || 'idle', speed: payload.speed || 0,
      attackT: payload.attackT || 0, rot: payload.rot || 0,
      x: payload.x || 0, y: payload.y || 0, z: payload.z || 0,
    };
  }

  sync(snapshot, dt) {
    if (!snapshot) return;
    const p = snapshot.player;
    if (this.activeRig) {
      this.activeRig.root.position.set(p.x, p.y, p.z);
      this.activeRig.root.rotation.y = p.rot;
      this.activeRig.update(dt, p);
    }
    if (this.remoteRig && this.remoteState) {
      const rs = this.remoteState;
      this.remoteRig.root.position.set(rs.x, rs.y, rs.z);
      this.remoteRig.root.rotation.y = rs.rot;
      this.remoteRig.update(dt, rs);
    }
    // 敌人
    const alive = new Set();
    for (const e of snapshot.enemies) {
      alive.add(e.id);
      let ev = this.enemyViews.get(e.id);
      if (!ev) { ev = new EnemyView(e, this.shared); this.scene.add(ev.group); this.enemyViews.set(e.id, ev); }
      ev.update(e, dt);
    }
    for (const [id, ev] of this.enemyViews) {
      if (!alive.has(id)) { this.scene.remove(ev.group); ev.dispose(); this.enemyViews.delete(id); }
    }
    // 投射物
    const pm = this.projMesh;
    let pi = 0;
    for (const b of snapshot.projectiles) {
      if (pi >= 64) break;
      const c = new THREE.Color(b.from === 'player' ? '#ffe0a0' : ELEMENTS[b.elem]?.color || '#ff6a5a');
      const d = _v2.set(b.x, b.y, b.z);
      const scale = b.radius > 1 ? 1.8 : 1;
      pm.setMatrixAt(pi, _m.compose(d, _q.identity(), _s.set(scale, scale, scale)));
      pm.setColorAt(pi, c);
      pi++;
    }
    pm.count = pi;
    pm.instanceMatrix.needsUpdate = true;
    if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    // 区域
    let zi = 0;
    for (const z of snapshot.zones) {
      if (zi >= 32) break;
      const c = new THREE.Color(z.safe ? '#6fe0a0' : (z.from === 'player' ? (ELEMENTS[z.elem]?.color || '#ffe0a0') : '#ff5a4a'));
      const d = new THREE.Vector3(z.x, (this.world ? this.world.heightAt(z.x, z.z) : 0) + 0.08, z.z);
      this.zoneMesh.setMatrixAt(zi, _m.compose(d, _qm.identity(), _s.set(z.r, z.r, z.r)));
      this.zoneMesh.setColorAt(zi, c);
      zi++;
    }
    this.zoneMesh.count = zi;
    this.zoneMesh.instanceMatrix.needsUpdate = true;
    if (this.zoneMesh.instanceColor) this.zoneMesh.instanceColor.needsUpdate = true;
    // 锁定
    if (snapshot.lockId) {
      const e = snapshot.enemies.find(x => x.id === snapshot.lockId);
      if (e && !e.dead) {
        this.lockRing.visible = true;
        this.lockRing.position.set(e.x, e.y + 0.06, e.z);
        const s = 1 + Math.sin(performance.now() * 0.006) * 0.08;
        this.lockRing.scale.setScalar(s * (e.boss ? 2.2 : 1.2));
      } else this.lockRing.visible = false;
    } else this.lockRing.visible = false;
    this.updateVfx(dt);
  }

  updateCamera(dt, p, input = {}) {
    const cr = this.cameraRig;
    if (cr.lookT > 0) cr.lookT = Math.max(0, cr.lookT - dt);
    if (cr.lookT <= 0 && p && p.moving > 0.4 && (input.moveForward || 0) > 0.2) {
      cr.yaw = dampAngle(cr.yaw, p.rot, 3.2, dt);
    }
    const target = _v.set(p ? p.x : 0, (p ? p.y : 0) + 1.45, p ? p.z : 0);
    if (p) {
      const la = Math.min((p.speed || 0) * 0.12, 1.2);
      target.x += Math.sin(cr.yaw) * la;
      target.z += Math.cos(cr.yaw) * la;
    }
    this.cameraTarget.x = damp(this.cameraTarget.x, target.x, 12, dt);
    this.cameraTarget.y = damp(this.cameraTarget.y, target.y, 12, dt);
    this.cameraTarget.z = damp(this.cameraTarget.z, target.z, 12, dt);
    const cp = Math.cos(cr.pitch), sp = Math.sin(cr.pitch);
    const dist = cr.dist;
    let cx = this.cameraTarget.x - Math.sin(cr.yaw) * cp * dist;
    let cz = this.cameraTarget.z - Math.cos(cr.yaw) * cp * dist;
    let cy = this.cameraTarget.y + sp * dist;
    if (this.world) {
      const gh = this.world.heightAt(cx, cz) + 0.35;
      if (cy < gh) cy = gh;
    }
    this.camPos.x = damp(this.camPos.x, cx, 12, dt);
    this.camPos.y = damp(this.camPos.y, cy, 12, dt);
    this.camPos.z = damp(this.camPos.z, cz, 12, dt);
    this.camera.position.copy(this.camPos);
    if (cr.shakeT > 0) {
      cr.shakeT -= dt;
      const a = cr.shakeAmp * (cr.shakeT / Math.max(0.001, cr.shakeDur));
      this.camera.position.x += (Math.random() - 0.5) * a * 0.02;
      this.camera.position.y += (Math.random() - 0.5) * a * 0.02;
      if (cr.shakeT <= 0) cr.shakeAmp = 0;
    }
    this.camera.lookAt(this.cameraTarget.x, this.cameraTarget.y + 0.15, this.cameraTarget.z);
    // 太阳跟随
    if (p) {
      this.sun.position.set(p.x + 38, p.y + 62, p.z + 24);
      this.sun.target.position.set(p.x, p.y, p.z);
    }
  }

  update(dt, snapshot, input) {
    if (snapshot) this.sync(snapshot, dt);
    const p = snapshot ? { ...snapshot.player, moving: input?.moving || 0 } : null;
    this.updateCamera(dt, p, input || {});
    if (this.world) this.world.update(dt, this.camera, snapshot?.player);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  // ── VFX ────────────────────────────────────────────────
  particleBurst(x, y, z, color, n = 16, speed = 3.4) {
    const c = new THREE.Color(color || '#ffffff');
    let count = 0;
    for (const p of this.particles) {
      if (p.life > 0) continue;
      const a = Math.random() * TAU, b = Math.random() * Math.PI;
      const s = speed * (0.4 + Math.random() * 0.8);
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.sin(b) * Math.cos(a) * s;
      p.vz = Math.sin(b) * Math.sin(a) * s;
      p.vy = Math.abs(Math.cos(b)) * s * 0.9 + 0.6;
      p.max = 0.4 + Math.random() * 0.4; p.life = p.max;
      p.r = c.r; p.g = c.g; p.b = c.b;
      if (++count >= n) break;
    }
  }

  slash(x, y, z, color, dir, heavy) {
    const s = this.slashes.find(o => o.life <= 0) || this.slashes[0];
    s.life = s.max = heavy ? 0.3 : 0.2;
    s.mesh.position.set(x, y, z);
    s.mesh.rotation.set(0, dir || 0, heavy ? -0.4 : 0.2);
    s.mesh.scale.setScalar(heavy ? 1.5 : 1.0);
    s.mesh.material.color.set(color || '#ffffff');
    s.mesh.visible = true;
    this.particleBurst(x, y, z, color, heavy ? 22 : 10, heavy ? 5 : 3);
  }

  ring(x, y, z, color, radius, dur = 0.45) {
    const r = this.rings.find(o => o.life <= 0) || this.rings[0];
    r.life = r.max = dur; r.r = radius || 2;
    r.mesh.position.set(x, y + 0.08, z);
    r.mesh.scale.setScalar(0.2);
    r.mesh.material.color.set(color || '#ffffff');
    r.mesh.visible = true;
  }

  vfx(kind, x, y, z, color, opts = {}) {
    switch (kind) {
      case 'slash': this.slash(x, y, z, color, opts.dir, false); break;
      case 'slashHeavy': this.slash(x, y, z, color, opts.dir, true); break;
      case 'enemySlash': this.slash(x, y, z, color, 0, false); break;
      case 'skill': this.ring(x, y, z, color, (opts.radius || 3), 0.5); this.particleBurst(x, y + 1, z, color, 26, 4.5); break;
      case 'burst': this.ring(x, y, z, color, (opts.radius || 6), 0.8); this.ring(x, y, z, '#ffffff', (opts.radius || 6) * 0.6, 0.5); this.particleBurst(x, y + 1, z, color, 60, 8); break;
      case 'telegraph': this.ring(x, y, z, '#ff5a4a', opts.radius || 3, 0.75); break;
      case 'bossSlam': this.ring(x, y, z, color, opts.radius || 5, 0.6); this.particleBurst(x, y + 0.4, z, color, 50, 7); break;
      case 'bossPhase': this.ring(x, y, z, color, 7, 1.0); this.particleBurst(x, y, z, color, 70, 9); break;
      case 'bossDie': this.ring(x, y, z, color, 9, 1.4); this.particleBurst(x, y + 1, z, color, 90, 10); break;
      case 'die': this.particleBurst(x, y, z, color, 18, 3); break;
      case 'land': this.ring(x, y, z, color, 1.6, 0.35); this.particleBurst(x, y, z, color, 12, 2); break;
      case 'glide': this.particleBurst(x, y + 0.5, z, color, 14, 2); break;
      case 'dodge': this.particleBurst(x, y, z, color, 12, 2.4); break;
      case 'switch': this.ring(x, y, z, color, 1.8, 0.4); this.particleBurst(x, y, z, color, 20, 3); break;
      case 'shieldBreak': this.particleBurst(x, y, z, color, 16, 3); break;
      default: break;
    }
  }

  addDamage(p) {
    if (p.target === 'player') {
      const slot = this.dmgPool.find(d => d.life <= 0);
      if (!slot) return;
      slot.life = 0.9; slot.max = 0.9;
      slot.x = p.x; slot.y = p.y; slot.z = p.z; slot.vy = 1.1;
      slot.text = '-' + p.dmg; slot.cls = 'dmg-player';
      slot.el.className = 'dmg-num dmg-player';
      slot.el.textContent = slot.text;
      slot.el.style.display = 'block';
      return;
    }
    const slot = this.dmgPool.find(d => d.life <= 0);
    if (!slot) return;
    slot.life = 0.85; slot.max = 0.85;
    slot.x = p.x; slot.y = p.y; slot.z = p.z; slot.vy = 1.6;
    slot.text = String(p.dmg);
    slot.cls = 'dmg-num ' + (p.crit ? 'crit ' : '') + (p.kind === 'burst' ? 'burst ' : '') + (p.reaction ? 'reaction' : '');
    slot.el.className = slot.cls;
    slot.el.textContent = slot.text;
    slot.el.style.color = p.reactionColor || (p.crit ? '#ffd98a' : '#fff3e0');
    slot.el.style.display = 'block';
    slot.el.style.transform = 'translate(-50%,-50%) scale(1)';
  }

  addReaction(p) {
    const slot = this.dmgPool.find(d => d.life <= 0);
    if (!slot) return;
    slot.life = 1.1; slot.max = 1.1;
    slot.x = p.x; slot.y = p.y + 0.2; slot.z = p.z; slot.vy = 1.2;
    slot.text = p.name; slot.cls = 'dmg-num reaction-label';
    slot.el.className = slot.cls;
    slot.el.textContent = p.name;
    slot.el.style.color = p.color || '#fff';
    slot.el.style.display = 'block';
  }

  updateVfx(dt) {
    // 粒子
    const attr = this.particleMesh.geometry.attributes;
    const pos = attr.position.array, col = attr.color.array;
    let n = 0;
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= 5.5 * dt;
      const a = Math.max(0, p.life / p.max);
      pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
      col[n * 3] = p.r * a; col[n * 3 + 1] = p.g * a; col[n * 3 + 2] = p.b * a;
      n++;
    }
    this.particleMesh.geometry.setDrawRange(0, n);
    attr.position.needsUpdate = true; attr.color.needsUpdate = true;
    // 斩击
    for (const s of this.slashes) {
      if (s.life <= 0) continue;
      s.life -= dt;
      const a = Math.max(0, s.life / s.max);
      s.mesh.material.opacity = a;
      s.mesh.scale.setScalar((s.max === 0.3 ? 1.5 : 1.0) * (1.2 - a * 0.25));
      if (s.life <= 0) s.mesh.visible = false;
    }
    // 环
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const a = Math.max(0, r.life / r.max);
      r.mesh.material.opacity = a * 0.8;
      r.mesh.scale.setScalar(r.r * (1.0 - a * 0.6));
      if (r.life <= 0) r.mesh.visible = false;
    }
    // 伤害数字
    for (const d of this.dmgPool) {
      if (d.life <= 0) continue;
      d.life -= dt;
      d.y += d.vy * dt;
      const s = this.toScreen(d.x, d.y, d.z);
      if (s.visible && d.life > 0) {
        const a = Math.min(1, d.life / 0.25);
        d.el.style.display = 'block';
        d.el.style.opacity = a;
        d.el.style.left = s.x + 'px';
        d.el.style.top = s.y + 'px';
        d.el.style.transform = `translate(-50%,-50%) scale(${d.cls.includes('crit') ? 1.25 : 1})`;
      } else {
        d.el.style.display = 'none';
      }
      if (d.life <= 0) d.el.style.display = 'none';
    }
  }

  toScreen(x, y, z) {
    _v.set(x, y, z).project(this.camera);
    const sx = (_v.x * 0.5 + 0.5) * (this.viewW || window.innerWidth);
    const sy = (-_v.y * 0.5 + 0.5) * (this.viewH || window.innerHeight);
    return { x: sx, y: sy, visible: _v.z < 1 && _v.z > -1 };
  }

  stats() {
    const info = this.renderer.info;
    return { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures };
  }

  dispose() {
    bus.off('hit'); bus.off('vfx'); bus.off('reaction');
    this.renderer.dispose();
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qm = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);

function qualityMap(q) { return q === 'low' ? 512 : q === 'medium' ? 1024 : 2048; }

class EnemyView {
  constructor(snap, shared) {
    this.shared = shared;
    this.group = new THREE.Group();
    this.t = Math.random() * 10;
    const def = snap;
    const color = def.color || '#8a8a8a';
    const scale = def.scale || 1;
    this.scale = scale;
    const mat = new THREE.MeshToonMaterial({ color, gradientMap: shared.ramp });
    this.mat = mat;
    let bodyGeo;
    if (def.defId.includes('slime')) bodyGeo = new THREE.SphereGeometry(0.48, 14, 10);
    else if (def.defId.includes('golem') || def.boss) bodyGeo = new THREE.BoxGeometry(0.9, 1.3, 0.7);
    else if (def.defId.includes('mage') || def.defId.includes('specter')) bodyGeo = new THREE.ConeGeometry(0.45, 1.1, 8);
    else if (def.defId.includes('beast')) bodyGeo = new THREE.BoxGeometry(1.0, 0.6, 0.55);
    else bodyGeo = new THREE.CapsuleGeometry(0.34, 0.6, 4, 8);
    this.body = new THREE.Mesh(bodyGeo, mat);
    this.body.position.y = def.boss ? 1.5 : 0.7;
    this.body.castShadow = true;
    this.group.add(this.body);
    if (!def.boss) {
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff2d0 });
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055 * scale, 6, 6), eyeMat);
        eye.position.set(0.14 * sx, 0.85, 0.42 * scale);
        this.group.add(eye);
      }
    }
    const aura = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.035, 4, 24),
      new THREE.MeshBasicMaterial({ color: ELEMENTS[def.elem]?.color || '#ffffff', transparent: true, opacity: 0.55 }),
    );
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.06;
    this.aura = aura; this.group.add(aura);
    if (def.boss) {
      const trim = new THREE.MeshToonMaterial({ color: new THREE.Color(def.color || '#b08a5c').multiplyScalar(0.55), gradientMap: shared.ramp });
      const stone = new THREE.MeshToonMaterial({ color: 0x6a6258, gradientMap: shared.ramp });
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.55, 0.62), stone);
      head.position.set(0, 2.35, 0.12); this.group.add(head);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: new THREE.Color(def.color || '#ff8a5a') }));
      visor.position.set(0, 2.38, 0.45); this.group.add(visor);
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.95, 0.36), stone);
        arm.position.set(0.78 * sx, 1.42, 0); arm.rotation.z = 0.08 * sx; this.group.add(arm);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.55, 0.42), trim);
        leg.position.set(0.26 * sx, 0.3, 0); this.group.add(leg);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.95, 5), new THREE.MeshToonMaterial({ color: 0xd8c8a0, gradientMap: shared.ramp }));
        horn.position.set(0.46 * sx, 2.8, 0.1); horn.rotation.z = 0.35 * sx;
        this.group.add(horn);
      }
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(def.color || '#ff8a5a'), transparent: true, opacity: 0.9 }));
      core.position.set(0, 1.55, 0.42); this.group.add(core); this.core = core;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.06, 5, 40), new THREE.MeshBasicMaterial({ color: 0xff8a5a, transparent: true, opacity: 0.45 }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.1; this.group.add(ring);
      this.ring = ring;
    }
    this.group.scale.setScalar(scale);
  }

  update(s, dt) {
    this.t += dt;
    const scl = this.scale;
    this.group.position.set(s.x, s.y, s.z);
    this.group.rotation.y = s.rot;
    const bob = s.defId.includes('slime') ? Math.abs(Math.sin(this.t * 4)) * 0.12 : 0;
    this.body.position.y = (s.boss ? 1.5 : 0.7) * (scl > 1.4 ? 1 : 1) + bob;
    this.body.scale.set(1, s.defId.includes('slime') ? 0.85 : 1, 1);
    if (s.windup > 0) {
      this.body.rotation.z = Math.sin(this.t * 40) * 0.06;
    } else this.body.rotation.z = damp(this.body.rotation.z, 0, 10, dt);
    const flash = s.hitFlash || 0;
    this.mat.emissive.setRGB(flash * 3, flash * 2.4, flash * 2);
    this.group.rotation.z = s.staggerT > 0 ? Math.sin(this.t * 9) * 0.08 : damp(this.group.rotation.z, 0, 8, dt);
    if (s.dead) {
      this.group.rotation.z = damp(this.group.rotation.z, 1.2, 4, dt);
      this.group.position.y = s.y - Math.min(1, (this.t % 1)) * 0.1;
    }
    this.aura.material.color.set(ELEMENTS[s.elem]?.color || '#ffffff');
    this.aura.rotation.z += dt * 1.5;
    this.aura.material.opacity = 0.35 + Math.sin(this.t * 2) * 0.15;
    if (this.ring) this.ring.rotation.z += dt * 0.4;
    if (this.core) this.core.rotation.y += dt * 2;
  }

  dispose() {
    this.group.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material !== this.mat) o.material.dispose();
    });
    this.mat.dispose();
  }
}
