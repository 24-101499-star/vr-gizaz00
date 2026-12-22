// Living-garden touches: path lanterns that kindle as you pass, paper lanterns that rise when a
// keeper's lantern is lit, a moon with shooting stars, and a mirror lake that ripples (screens only).
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { LAKE, WATER_Y, heightAt, PLAZA } from './terrain.js';

const radial = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.4)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
})();
export const glowTex = radial;

export class Garden {
  constructor(G, scene) {
    this.G = G; this.scene = scene; this.t = 0;
    this.deco = G.propsRoot.userData.decoList || [];
    this.makeSkyLanterns();
    this.makeMoon();
    this.mirror = null; this.rip = []; this.ripI = 0; this.ripT = 1.5;
    for (let i = 0; i < 8; i++) this.rip.push(new THREE.Vector3(0, 0, -100));
  }

  // ---------------------------------------------------------- glowing footsteps (dusk and night)
  makeSteps() {
    const g = new THREE.PlaneGeometry(1.1, 1.1); g.rotateX(-Math.PI / 2);
    this.steps = [];
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: radial, color: 0x9fe8ff, blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      m.visible = false; m.renderOrder = 2; m.userData.t = 99; this.scene.add(m); this.steps.push(m);
    }
    this.stepI = 0; this.stepD = 0; this.lastP = null; this.foot = 1;
  }
  updateSteps(dt, P, dusk, groundAt, yaw) {
    if (!this.steps) this.makeSteps();
    if (!this.lastP) this.lastP = P.clone();
    const moved = Math.hypot(P.x - this.lastP.x, P.z - this.lastP.z); this.lastP.copy(P);
    if (moved < 2) this.stepD += moved;            // ignore teleports
    if (this.stepD > 0.72) {
      this.stepD = 0; this.foot *= -1;
      this.G.sound.step?.(dusk);
      if (dusk > 0.25) {
        const m = this.steps[this.stepI++ % this.steps.length];
        const sx = Math.cos(yaw) * 0.16 * this.foot, sz = -Math.sin(yaw) * 0.16 * this.foot;
        m.position.set(P.x + sx, (groundAt ? groundAt(P.x + sx, P.z + sz) : P.y) + 0.05, P.z + sz);
        m.userData.t = 0; m.userData.k = dusk; m.visible = true; m.scale.setScalar(0.6);
      }
    }
    for (const m of this.steps) {
      if (!m.visible) continue;
      const u = m.userData; u.t += dt;
      const k = u.t < 0.25 ? u.t / 0.25 : Math.max(0, 1 - (u.t - 0.25) / 3.6);
      m.material.opacity = 0.75 * k * u.k; m.scale.setScalar(0.6 + 0.5 * Math.min(1, u.t / 0.5));
      if (k <= 0) m.visible = false;
    }
  }

  // ---------------------------------------------------------- path lanterns
  updateLanterns(dt, P, dusk, finale) {
    for (const d of this.deco) {
      const near = (d.x - P.x) ** 2 + (d.z - P.z) ** 2 < 13 * 13;
      if (!d.on && (near || finale)) {
        d.on = true;
        if (near && this.t > 2 && !finale) this.G.sound.chime?.(d.i);
      }
      const tgt = d.on ? 1 : 0;
      if (Math.abs(tgt - d.lvl) > 0.002) d.lvl += (tgt - d.lvl) * (1 - Math.exp(-1.6 * dt));
      const b = d.lvl * (0.12 + 0.88 * dusk) * (this.power ?? 1);   // the storm can cut the power
      d.glass.emissiveIntensity = 0.4 + 2.6 * b;
      d.glowMat.opacity = 0.08 + 0.7 * b;
      d.pool.material.opacity = 0.5 * d.lvl * dusk * (this.power ?? 1);
      d.pool.visible = d.pool.material.opacity > 0.01;
    }
  }

  // ---------------------------------------------------------- floating paper lanterns
  makeSkyLanterns() {
    const N = 64;
    // a rice-paper sky lantern: rounded shoulders, open glowing base, ribbed paper lit from inside
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12, y = -0.2 + t * 0.44; const r = 0.115 + 0.075 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - (t > 0.86 ? (t - 0.86) * 0.9 : 0); pts.push(new THREE.Vector2(Math.max(0.01, r), y)); }
    pts.push(new THREE.Vector2(0.0, 0.245));
    const body = new THREE.LatheGeometry(pts, 16);
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, '#fff4c8'); gr.addColorStop(0.35, '#ffc56a'); gr.addColorStop(1, '#d9672a');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 128); g.fillStyle = 'rgba(120,40,10,0.18)'; for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 2, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.96, fog: false, toneMapped: false });
    this.lan = new THREE.InstancedMesh(body, mat, N); this.lan.frustumCulled = false; this.lan.count = 0;
    const cols = [0xffffff, 0xfff0e0, 0xffe6cc, 0xfff6ea];
    for (let i = 0; i < N; i++) this.lan.setColorAt(i, new THREE.Color(cols[i % 4]));
    this.lanD = [];
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(-999), 3));
    this.lanH = new THREE.Points(hg, new THREE.PointsMaterial({ map: radial, color: 0xffa860, size: 2.8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.lanH.frustumCulled = false;
    this.scene.add(this.lan, this.lanH);
    this.N = N;
  }
  release(x, z, n = 12, spread = 5) {
    for (let k = 0; k < n; k++) {
      if (this.lanD.length >= this.N) this.lanD.shift();
      const a = Math.random() * 6.28, r = Math.random() * spread;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      this.lanD.push({ x: px, z: pz, y: heightAt(px, pz) + 1.2, v: 0.5 + Math.random() * 0.5, p: Math.random() * 6.28, s: 0.9 + Math.random() * 0.8, t: -Math.random() * 2.5 });
    }
  }
  updateSkyLanterns(dt) {
    const D = this.D || (this.D = new THREE.Object3D()), hp = this.lanH.geometry.attributes.position;
    this.lanD = this.lanD.filter((d) => d.y < 70);
    this.lan.count = this.lanD.length;
    this.lanD.forEach((d, i) => {
      d.t += dt; const go = Math.max(0, d.t);
      d.y += d.v * dt * Math.min(1, go * 0.5); d.x += Math.sin(this.t * 0.3 + d.p) * 0.25 * dt + 0.35 * dt; d.z += Math.cos(this.t * 0.27 + d.p) * 0.2 * dt;
      const f = Math.min(1, Math.max(0, d.t + 2.5) / 1.5) * Math.min(1, (70 - d.y) / 10);
      D.position.set(d.x, d.y, d.z); D.rotation.set(Math.sin(this.t * 0.8 + d.p) * 0.07, d.p + this.t * 0.05, Math.cos(this.t * 0.7 + d.p) * 0.07);
      D.scale.setScalar(d.s * f + 1e-4); D.updateMatrix(); this.lan.setMatrixAt(i, D.matrix);
      hp.setXYZ(i, d.x, f > 0.3 ? d.y - 0.05 : -999, d.z);
    });
    for (let i = this.lanD.length; i < this.N; i++) hp.setXYZ(i, 0, -999, 0);
    this.lan.instanceMatrix.needsUpdate = true; hp.needsUpdate = true;
  }

  // ---------------------------------------------------------- moon and shooting stars
  makeMoon() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#f3f2ea'; g.fillRect(0, 0, 256, 128);
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(150,150,160,${0.08 + r() * 0.18})`; g.beginPath(); g.arc(r() * 256, r() * 128, 3 + r() * 16, 0, 6.28); g.fill(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), new THREE.MeshBasicMaterial({ map: tex, fog: false, transparent: true, opacity: 0 }));
    this.moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial, color: 0x9fb4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.moonHalo.scale.set(120, 120, 1);
    this.moon.renderOrder = 20; this.moonHalo.renderOrder = 21; this.moon.material.depthWrite = false;
    this.moonDir = new THREE.Vector3(-0.45, 0.42, 0.6).normalize();
    this.shoot = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial, color: 0xe6eeff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.shootT = 6; this.shootA = -1; this.shootP = new THREE.Vector3(); this.shootV = new THREE.Vector3();
    this.scene.add(this.moon, this.moonHalo, this.shoot);
  }
  updateSky(dt, cam, night) {
    const cp = cam.getWorldPosition(this._cp || (this._cp = new THREE.Vector3()));
    this.moon.position.copy(cp).addScaledVector(this.moonDir, 420); this.moonHalo.position.copy(this.moon.position);
    const clear = 1 - (this.G.env.storm || 0); this.moon.material.opacity = night * clear; this.moonHalo.material.opacity = 0.35 * night * clear;
    this.moon.visible = this.moonHalo.visible = night > 0.02;
    if (night < 0.6) { this.shoot.material.opacity = 0; return; }
    if (this.shootA < 0) {
      this.shootT -= dt;
      if (this.shootT <= 0) {
        this.shootA = 0; const a = Math.random() * 6.28, e = 0.45 + Math.random() * 0.45;
        this.shootP.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(400);
        this.shootV.set(-Math.sin(a), -0.35, Math.cos(a)).normalize().multiplyScalar(Math.random() < 0.5 ? 175 : -175);
      }
    } else {
      this.shootA += dt; const k = this.shootA / 0.85;
      if (k >= 1) { this.shootA = -1; this.shootT = 9 + Math.random() * 16; this.shoot.material.opacity = 0; return; }
      this.shoot.position.copy(cp).add(this.shootP).addScaledVector(this.shootV, this.shootA);
      const a = this.shoot.position.clone().project(cam), b = this.shoot.position.clone().addScaledVector(this.shootV, 0.05).project(cam);
      this.shoot.material.rotation = Math.atan2(b.y - a.y, (b.x - a.x) * cam.aspect);
      this.shoot.scale.set(50, 1.3, 1); this.shoot.renderOrder = 21; this.shoot.material.opacity = Math.sin(Math.PI * k) * 0.9 * night;
    }
  }

  // ---------------------------------------------------------- footsteps that glow after dark
  makeSteps() {
    const N = 40, g = new THREE.PlaneGeometry(0.62, 0.62); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ map: radial, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    this.steps = new THREE.InstancedMesh(g, m, N); this.steps.frustumCulled = false; this.steps.renderOrder = 2;
    this.steps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    this.stepD = []; for (let i = 0; i < N; i++) this.stepD.push({ x: 0, y: -99, z: 0, t: 99 });
    this.stepI = 0; this.walked = 0; this.side = 1; this.lastP = null;
    this.scene.add(this.steps);
  }
  updateSteps(dt, P, dusk) {
    if (!this.steps) this.makeSteps();
    const lp = this.lastP || (this.lastP = P.clone());
    const dx = P.x - lp.x, dz = P.z - lp.z, d = Math.hypot(dx, dz);
    if (d > 4) { lp.copy(P); return; }               // teleport: no trail
    if (d > 0.001) {
      this.walked += d;
      if (this.walked > 0.72) {
        this.walked = 0; this.side = -this.side;
        this.G.sound.step?.(this.G.player.xr);
        if (dusk > 0.12) {
          const nx = -dz / d, nz = dx / d, s = this.stepD[this.stepI++ % this.stepD.length];
          s.x = P.x + nx * 0.14 * this.side; s.z = P.z + nz * 0.14 * this.side; s.y = P.y + 0.035; s.t = 0;
        }
      }
      lp.copy(P);
    }
    const D = this.D || (this.D = new THREE.Object3D()), c = this._sc || (this._sc = new THREE.Color());
    let any = false;
    this.stepD.forEach((s, i) => {
      s.t += dt; const life = 6.5, k = s.t / life;
      const a = k < 1 ? Math.pow(1 - k, 1.6) * Math.min(1, s.t * 8) * dusk : 0;
      D.position.set(s.x, s.y, s.z); D.rotation.set(0, i, 0); D.scale.setScalar(a > 0 ? 0.75 + 0.5 * Math.min(1, s.t * 3) : 1e-4); D.updateMatrix();
      this.steps.setMatrixAt(i, D.matrix);
      c.setRGB(0.45 * a, 0.78 * a, 1.0 * a); this.steps.setColorAt(i, c);
      if (a > 0) any = true;
    });
    this.steps.visible = any;
    if (any) { this.steps.instanceMatrix.needsUpdate = true; this.steps.instanceColor.needsUpdate = true; }
  }

  // ---------------------------------------------------------- mirror lake (screens only)
  buildMirror(renderer) {
    try {
      const g = new THREE.CircleGeometry(LAKE.r + 1.2, 72);
      const m = new Reflector(g, {
        textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, color: 0x0d1a14,
        shader: {
          uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uT: { value: 0 }, uR: { value: this.rip }, uC: { value: new THREE.Vector3(LAKE.x, 0, LAKE.z) }, uRad: { value: LAKE.r + 1.2 }, uNight: { value: 0 } },
          vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; uniform float uT, uRad, uNight; uniform vec3 uR[8]; uniform vec3 uC; varying vec4 vUv; varying vec3 vW;
            void main(){
              vec2 n = 0.008 * vec2(sin(vW.x * 3.1 + uT * 1.1) + sin(vW.z * 2.3 - uT * 0.8 + vW.x * 0.7), cos(vW.z * 2.9 + uT * 0.9) + sin(vW.x * 1.7 + uT * 0.6 - vW.z * 0.5));
              float gl = 0.0;
              for (int i = 0; i < 8; i++) { vec2 d = vW.xz - uR[i].xy; float r = length(d) + 0.0001; float age = uT - uR[i].z; float ring = r - age * 1.25;
                float a = exp(-ring * ring * 7.0) * exp(-age * 0.8) * step(0.0, age) * smoothstep(0.0, 0.25, age) / (1.0 + r * 0.15); float w = sin(ring * 13.0) * a; n += d / r * w * 0.06; gl += max(w, 0.0) * 0.4; }
              vec4 uv = vUv; uv.xy += n * uv.w; vec3 refl = texture2DProj(tDiffuse, uv).rgb;
              vec3 V = normalize(cameraPosition - vW); float fr = 0.2 + 0.72 * pow(1.0 - max(V.y, 0.0), 2.5);
              float edge = smoothstep(uRad, uRad - 2.2, length(vW.xz - uC.xz));
              vec3 c = mix(color, refl, fr) + gl * mix(vec3(0.5, 0.55, 0.5), vec3(0.3, 0.36, 0.5), uNight);
              gl_FragColor = vec4(c, (0.42 + 0.5 * fr) * edge);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }`,
        },
      });
      m.material.transparent = true; m.material.depthWrite = false;
      m.rotation.x = -Math.PI / 2; m.position.set(LAKE.x, WATER_Y + 0.012, LAKE.z); m.renderOrder = 3;
      this.scene.add(m); this.mirror = m;
    } catch (e) { console.warn('mirror lake unavailable', e); this.mirror = null; }
  }
  ripple(x, z, delay = 0) { this.rip[this.ripI++ % 8].set(x, z, this.t + delay); }

  update(dt, { P, cam, night, dusk, finale, mirrorOn, groundAt, yaw = 0 }) {
    this.t += dt;
    this.updateSteps(dt, P, dusk, groundAt, yaw);
    this.updateLanterns(dt, P, dusk, finale);
    this.updateSkyLanterns(dt);
    this.updateSky(dt, cam, night);
    if (this.mirror) {
      this.mirror.visible = mirrorOn;
      const u = this.mirror.material.uniforms; u.uT.value = this.t; u.uNight.value = night;
      this.ripT -= dt;
      if (this.ripT <= 0) { this.ripT = 0.8 + Math.random() * 1.6; const a = Math.random() * 6.28, r = Math.random() * (LAKE.r - 2); this.ripple(LAKE.x + Math.cos(a) * r, LAKE.z + Math.sin(a) * r); }
    }
  }
}
export { PLAZA };
