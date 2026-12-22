// The fish lake: a shoal of Nile tilapia and a few koi, swans gliding, and feeding.
import * as THREE from 'three';
import { LAKE, WATER_Y, heightAt } from './terrain.js';

function fishGeometry() {
  // streamlined body (lathe) + forked tail + dorsal fin, pointing +z
  const pts = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, 0.8)) * 0.065 * (1 - 0.35 * t), t * 0.34 - 0.17)); }
  const body = new THREE.LatheGeometry(pts, 10); body.rotateX(Math.PI / 2); body.scale(0.75, 1.15, 1);
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.15, 0, 0.07, -0.25, 0, 0.0, -0.21, 0, 0, -0.15, 0, -0.07, -0.25, 0, 0.0, -0.21, 0, 0.06, 0.02, 0, 0.1, -0.06, 0, 0.06, -0.1], 3));
  tail.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(18).fill(0.5), 2));
  tail.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(27).fill(0).map((_, i) => (i % 3 === 0 ? 1 : 0)), 3));
  const b = body.toNonIndexed(); b.deleteAttribute('uv'); b.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(b.attributes.position.count * 2).fill(0.5), 2));
  const merged = new THREE.BufferGeometry();
  const pa = [...b.attributes.position.array, ...tail.attributes.position.array];
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pa, 3)); merged.computeVertexNormals();
  return merged;
}

export class Lake {
  constructor(scene, assets) {
    this.scene = scene;
    const N = 46;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.35, side: THREE.DoubleSide });
    const u = { value: 0 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = u;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3][0] * 3.1 + instanceMatrix[3][2] * 2.3;
        float back = clamp(-position.z / 0.25, 0.0, 1.0);
        transformed.x += sin(uT * 9.0 + ph - position.z * 12.0) * 0.035 * back * back;`);
    };
    this.u = u;
    this.fish = new THREE.InstancedMesh(fishGeometry(), mat, N); this.fish.frustumCulled = false; this.fish.castShadow = false;
    const col = new THREE.Color();
    this.f = [];
    for (let i = 0; i < N; i++) {
      const koi = i % 9 === 0;
      col.set(koi ? 0xe0702c : 0x8d9488).offsetHSL(0, 0, (Math.random() - 0.5) * 0.1);
      this.fish.setColorAt(i, col);
      const r = 2 + Math.random() * (LAKE.r - 3);
      this.f.push({ a: Math.random() * 6.28, r, sp: (0.25 + Math.random() * 0.25) * (Math.random() < 0.5 ? 1 : -1), d: 0.35 + Math.random() * 0.6, s: koi ? 1.5 : 0.9 + Math.random() * 0.5, p: new THREE.Vector3(), w: Math.random() * 6 });
    }
    scene.add(this.fish);
    // swans
    this.swans = [];
    for (let i = 0; i < 3; i++) {
      const s = assets.swan.clone(true); s.scale.setScalar(1.25);
      s.traverse((c) => { if (c.isMesh) c.castShadow = true; });
      s.userData = { kind: 'swan', label: 'Mute swan', a: i * 2.1, r: 4 + i * 2, sp: 0.05 + i * 0.015 };
      scene.add(s); this.swans.push(s);
    }
    // food pellets and ripples
    this.food = null;
    this.ripples = [];
    const rg = new THREE.RingGeometry(0.9, 1, 48); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); m.position.y = WATER_Y + 0.02; scene.add(m); this.ripples.push({ m, t: 9 }); }
    this.ri = 0;
  }

  // throw food from the shore toward where the visitor is looking
  feed(from, dir) {
    const p = new THREE.Vector3(from.x + dir.x * 3.5, WATER_Y, from.z + dir.z * 3.5);
    const d = Math.hypot(p.x - LAKE.x, p.z - LAKE.z);
    if (d > LAKE.r - 0.8) { const k = (LAKE.r - 1) / d; p.x = LAKE.x + (p.x - LAKE.x) * k; p.z = LAKE.z + (p.z - LAKE.z) * k; }
    this.food = { p, t: 10 };
    for (let i = 0; i < 3; i++) this.ripple(p.x + (Math.random() - 0.5) * 0.6, p.z + (Math.random() - 0.5) * 0.6, i * 0.25);
    return p;
  }
  ripple(x, z, delay = 0) { const r = this.ripples[this.ri++ % this.ripples.length]; r.m.position.x = x; r.m.position.z = z; r.t = -delay; }

  update(dt, t) {
    this.u.value = t;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
    if (this.food) { this.food.t -= dt; if (this.food.t < 0) this.food = null; }
    this.f.forEach((f, i) => {
      const prev = f.p.clone();
      if (this.food && i % 3 !== 2) {
        // swim to the food, rise toward the surface
        const tgt = this.food.p, ang = i * 2.4 + t * 0.6;
        const tx = tgt.x + Math.cos(ang) * 0.6, tz = tgt.z + Math.sin(ang) * 0.6;
        f.p.x += (tx - f.p.x) * Math.min(1, dt * 1.2); f.p.z += (tz - f.p.z) * Math.min(1, dt * 1.2);
        f.p.y += (WATER_Y - 0.12 - f.p.y) * Math.min(1, dt * 1.5);
        f.a = Math.atan2(f.p.z - LAKE.z, f.p.x - LAKE.x); f.r = Math.hypot(f.p.x - LAKE.x, f.p.z - LAKE.z);
      } else {
        f.a += f.sp * dt / Math.max(1, f.r) * 3;
        f.w += dt;
        const r = f.r + Math.sin(f.w * 0.3) * 0.8;
        const x = LAKE.x + Math.cos(f.a) * r, z = LAKE.z + Math.sin(f.a) * r;
        const floor = heightAt(x, z) + 0.15;
        const y = Math.max(floor, WATER_Y - f.d + Math.sin(f.w * 0.5) * 0.1);
        f.p.lerp(new THREE.Vector3(x, Math.min(y, WATER_Y - 0.12), z), Math.min(1, dt * 2));
      }
      const dx = f.p.x - prev.x, dz = f.p.z - prev.z;
      if (Math.abs(dx) + Math.abs(dz) > 1e-5) f.yaw = Math.atan2(dx, dz);
      E.set(0, f.yaw || 0, 0); Q.setFromEuler(E); S.setScalar(f.s);
      M.compose(f.p, Q, S); this.fish.setMatrixAt(i, M);
    });
    this.fish.instanceMatrix.needsUpdate = true;
    for (const s of this.swans) {
      const d = s.userData; d.a += d.sp * dt;
      let x = LAKE.x + Math.cos(d.a) * d.r, z = LAKE.z + Math.sin(d.a) * d.r * 0.8;
      if (this.food) { x += (this.food.p.x - x) * 0.3; z += (this.food.p.z - z) * 0.3; }
      const px = s.position.x, pz = s.position.z;
      s.position.x += (x - px) * Math.min(1, dt * 0.8); s.position.z += (z - pz) * Math.min(1, dt * 0.8);
      s.position.y = WATER_Y - 0.06 + Math.sin(t * 1.3 + d.a) * 0.01;
      const vx = s.position.x - px, vz = s.position.z - pz;
      if (Math.abs(vx) + Math.abs(vz) > 1e-5) s.rotation.y = Math.atan2(-vz, vx);
    }
    for (const r of this.ripples) {
      r.t += dt; const k = r.t / 2.2;
      if (k < 0 || k > 1) { r.m.material.opacity = 0; continue; }
      r.m.scale.setScalar(0.1 + k * 1.6); r.m.material.opacity = (1 - k) * 0.5;
    }
  }
}
