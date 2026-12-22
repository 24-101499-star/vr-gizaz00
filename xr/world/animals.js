// Animals: loading, real-world scale, simple behaviours (wander, herd, float, the crocodile).
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, riverX, WATER_Y, KOPJE, smooth } from './terrain.js';
import { colliders, rr } from './flora.js';
// places animals must never walk into (e.g. the inside of the coral grotto), on top of every tree and rock collider
export const animalBlockers = [];
import { SPECIES } from './data.js';

// size: h = height, l = body length. yaw: model facing correction.
const CFG = {
  lion:      { size: { l: 2.5 }, yaw: 0, clips: {}, count: 3 },
  giraffe:   { size: { h: 5.0 }, yaw: 0, clips: { idle: 'loopIdle01', eat: 'loopEating', walk: 'loopWalk' }, speed: 0.95, count: 4, area: [-82, -36, -48, 14] },
  zebra:     { size: { h: 1.45 }, yaw: 0, clips: { idle: 'Idle01', eat: 'Eating', walk: 'Trot' }, speed: 0.9, count: 12, area: [-100, -58, -6, 44], herd: true },
  cheetah:   { size: { l: 2.0 }, yaw: 0, clips: { idle: 'Idle', walk: 'Walk' }, speed: 0.5, count: 2, area: [-54, -22, 26, 48] },
  ostrich:   { size: { h: 2.4 }, yaw: 0, clips: { idle: 'Play)' }, count: 3, area: [-116, -86, -46, -14], still: true },
  hippo:     { size: { l: 3.9 }, yaw: -Math.PI / 2, clips: { idle: 'Armature|Armature|Idle|Idle:BaseAnimation', eat: 'Armature|Armature|Yawn|Yawn:BaseAnimation' }, count: 5, float: true },
  crocodile: { size: { l: 4.4 }, yaw: 0, clips: { walk: 'Swim' }, count: 2, croc: true },
  flamingo:  { size: { h: 1.35 }, yaw: 0, clips: {}, count: 20 },
  elephant:  { size: { h: 3.2 }, yaw: -Math.PI / 2, clips: { idle: 'CINEMA_4D_Principal' }, count: 3, pen: { x: 24, z: -100, r: 11 }, still: true },
  rhino:     { size: { l: 3.7 }, yaw: 0, clips: { idle: 'Action' }, count: 2, pen: { x: -24, z: -100, r: 6 }, still: true },
};
export const ANIMAL_CFG = CFG;

const tmpBox = new THREE.Box3(), tmpV = new THREE.Vector3();

function normalise(root, size) {
  root.updateMatrixWorld(true);
  tmpBox.setFromObject(root, true);
  const s = tmpBox.getSize(tmpV);
  const k = size.h ? size.h / s.y : size.l / Math.max(s.x, s.z);
  return { k, minY: tmpBox.min.y * k, cx: (tmpBox.min.x + tmpBox.max.x) / 2 * k, cz: (tmpBox.min.z + tmpBox.max.z) / 2 * k, dims: s.clone().multiplyScalar(k) };
}

export class Animals {
  constructor(scene) { this.scene = scene; this.list = []; this.mixers = []; this.t = 0; this.gltfs = {}; }

  async load(loader, onEach) {
    const ids = Object.keys(CFG);
    await Promise.all(ids.map(async (id) => {
      const gl = await loader.loadAsync(SPECIES[id].model);
      this.gltfs[id] = gl;
      this.spawnAll(id, gl);
      onEach && onEach(id);
    }));
  }

  spawnAll(id, gl) {
    const cfg = CFG[id];
    const base = gl.scene;
    base.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    // measure once in a resting pose
    let norm;
    {
      const probe = SkeletonUtils.clone(base);
      if (gl.animations.length) { const mx = new THREE.AnimationMixer(probe); const c = gl.animations.find((a) => a.name === (cfg.clips.idle || cfg.clips.walk)) || gl.animations[0]; mx.clipAction(c).play(); mx.update(0.01); }
      norm = normalise(probe, cfg.size);
    }
    for (let i = 0; i < cfg.count; i++) {
      const inner = SkeletonUtils.clone(base);
      inner.scale.setScalar(norm.k);
      inner.position.set(-norm.cx, -norm.minY, -norm.cz).applyAxisAngle(new THREE.Vector3(0, 1, 0), cfg.yaw);
      inner.rotation.y = cfg.yaw;
      const holder = new THREE.Group(); holder.add(inner); holder.name = id;
      const a = { id, holder, inner, cfg, dims: norm.dims, mixer: null, actions: {}, state: 'idle', timer: rr(1, 6), target: new THREE.Vector3(), speed: cfg.speed || 1, i, heading: rr(0, 6.28), scanned: false, bob: rr(0, 6) };
      a.radius = Math.max(norm.dims.x, norm.dims.z) * 0.45;
      if (gl.animations.length) {
        a.mixer = new THREE.AnimationMixer(inner);
        for (const key in cfg.clips) { const clip = gl.animations.find((c) => c.name === cfg.clips[key]); if (clip) a.actions[key] = a.mixer.clipAction(clip); }
        if (!Object.keys(a.actions).length) a.actions.idle = a.mixer.clipAction(gl.animations[0]);
        const first = a.actions.idle || a.actions.eat || a.actions.walk; first.play(); first.time = rr(0, first.getClip().duration);
        a.mixer.update(0);
        this.mixers.push(a.mixer);
      }
      this.place(a);
      holder.userData.animal = a;
      this.scene.add(holder);
      this.list.push(a);
    }
  }

  place(a) {
    const { id, cfg, i } = a; let x = 0, z = 0;
    if (id === 'lion') {
      const spots = [[KOPJE.x + 1, KOPJE.z + 0.5, 2.2, 0.9], [-63, 6.5, 0, 2.4], [-61, 9.5, 0, 3.6]];
      [x, z] = spots[i]; a.yOff = spots[i][2]; a.heading = spots[i][3];
    } else if (cfg.area) {
      const [x0, x1, z0, z1] = cfg.area;
      if (cfg.herd && i > 0) { const lead = this.list.find((b) => b.id === id && b.i === 0); x = lead.holder.position.x + rr(-6, 6); z = lead.holder.position.z + rr(-6, 6); a.offset = new THREE.Vector2(rr(-7, 7), rr(-7, 7)); }
      else { x = rr(x0, x1); z = rr(z0, z1); }
      a.area = cfg.area;
    } else if (id === 'elephant') { [x,z]=[[19,-97],[27,-97],[24,-105]][i]; } else if (cfg.pen) { const ang = rr(0, 6.28), d = rr(0, cfg.pen.r * 0.6); x = cfg.pen.x + Math.cos(ang) * d; z = cfg.pen.z + Math.sin(ang) * d; }
    else if (cfg.float) { z = [8, 22, 31, 45, 52][i]; x = riverX(z) + [-1, 2, -3, 1, -2][i]; a.home = new THREE.Vector3(x, 0, z); }
    else if (id === 'crocodile') { z = [-26, -70][i]; x = riverX(z) + 7.5; a.home = new THREE.Vector3(x, 0, z); a.heading = -Math.PI / 2; }
    else if (id === 'flamingo') { z = -50 + i * 0.95 + rr(-0.4, 0.4); if (Math.abs(z + 40) < 1.8) z += 3.8 * Math.sign(z + 40 || 1); x = riverX(z) - rr(8.4, 12.4); a.heading = rr(-0.6, 0.6) - Math.PI / 2; }
    if (!cfg.float && id !== 'crocodile' && id !== 'lion') {
      for (let k = 0; k < 8; k++) {
        for (const c of [...colliders, ...animalBlockers]) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), r = c.r + a.radius + 0.4; if (d < r) { const n = d > 1e-3 ? 1 / d : 1; x = c.x + dx * n * r; z = c.z + dz * n * r; } }
        for (const b of this.list) { if (b === a) continue; const bp = b.holder.position, dx = x - bp.x, dz = z - bp.z, d = Math.hypot(dx, dz), r = (a.radius + b.radius) * 0.9; if (d < r && !(cfg.herd && b.id === id)) { const n = d > 1e-3 ? 1 / d : 1; x = bp.x + dx * n * r; z = bp.z + dz * n * r; } }
        if (cfg.pen) { const dx = x - cfg.pen.x, dz = z - cfg.pen.z, d = Math.hypot(dx, dz), lim = cfg.pen.r - a.radius - 1; if (d > lim) { x = cfg.pen.x + dx / d * lim; z = cfg.pen.z + dz / d * lim; } }
      }
    }
    if (cfg.still) a.heading = Math.atan2(0 - x, 30 - z) + rr(-0.6, 0.6);   // face roughly toward the visitors' paths
    a.holder.position.set(x, this.groundY(a, x, z), z);
    a.holder.rotation.y = a.heading;
    this.pickTarget(a);
  }

  groundY(a, x, z) {
    if (a.cfg.float) return WATER_Y - a.dims.y * 0.62;
    if (a.id === 'crocodile') { const h = heightAt(x, z); return h < WATER_Y ? WATER_Y - a.dims.y * 0.55 : h; }
    return heightAt(x, z) + (a.yOff || 0);
  }

  pickTarget(a) {
    const c = a.cfg;
    if (c.area) { const [x0, x1, z0, z1] = c.area; a.target.set(rr(x0, x1), 0, rr(z0, z1)); }
    else if (c.pen) { const ang = rr(0, 6.28), d = rr(0, c.pen.r); a.target.set(c.pen.x + Math.cos(ang) * d, 0, c.pen.z + Math.sin(ang) * d); }
  }

  setState(a, s) {
    if (a.state === s) return; a.state = s;
    const next = a.actions[s] || (s === 'eat' ? a.actions.idle : null) || a.actions.idle || a.actions.walk;
    if (!next) return;
    for (const k in a.actions) if (a.actions[k] !== next && a.actions[k].isRunning()) a.actions[k].fadeOut(0.4);
    next.reset().fadeIn(0.4).play();
  }

  update(dt, player, viewDir) {
    this.t += dt;
    for (const a of this.list) {
      const p = a.holder.position;
      const dist = Math.hypot(p.x - player.x, p.z - player.z);
      a.near = dist;
      const awake = dist < (this.xrLite ? 70 : 90);
      if (a.mixer && awake && (!this.xrLite || a.holder.visible)) {
        a.acc = (a.acc || 0) + dt;
        const step = this.xrLite ? (dist < 22 ? 1 / 30 : 1 / 15) : (dist < 30 ? 0 : dist < 60 ? 1 / 30 : 1 / 15);
        if (a.acc >= step) { a.mixer.update(a.acc * (a.freeze ? 0 : 1)); a.acc = 0; }
      }
      if (!awake) continue;
      const c = a.cfg;
      if (a.id === 'crocodile') { this.croc(a, dt, player, viewDir); continue; }
      if (c.float) { // hippos drift and surface
        a.bob += dt; const sink = Math.sin(a.bob * 0.35) * 0.14;
        p.x = a.home.x + Math.sin(a.bob * 0.07) * 2.2; p.z = a.home.z + Math.cos(a.bob * 0.05) * 3;
        p.y = WATER_Y - a.dims.y * 0.62 + sink;
        a.holder.rotation.y = a.heading + Math.sin(a.bob * 0.05) * 0.6;
        a.timer -= dt; if (a.timer < 0) { this.setState(a, a.state === 'eat' ? 'idle' : (Math.random() < 0.35 ? 'eat' : 'idle')); a.timer = a.state === 'eat' ? 6 : rr(8, 18); }
        continue;
      }
      if (a.id === 'flamingo') { a.bob += dt; a.holder.position.y = heightAt(p.x, p.z) + Math.sin(a.bob * 0.9 + a.i) * 0.008; continue; }
      if (a.id === 'lion') { a.bob += dt; a.inner.scale.y = a.inner.scale.x * (1 + Math.sin(a.bob * 1.6) * 0.008); continue; }
      if (c.still) continue;
      // wanderers
      if (c.herd && a.i > 0) {
        const lead = this.list.find((b) => b.id === a.id && b.i === 0);
        a.target.set(lead.holder.position.x + a.offset.x, 0, lead.holder.position.z + a.offset.y);
        const d = Math.hypot(a.target.x - p.x, a.target.z - p.z);
        if (d > 2.2) this.walk(a, dt, d > 6 ? 1.0 : 0.6); else this.setState(a, lead.state === 'walk' ? 'idle' : lead.state === 'eat' ? 'eat' : 'idle');
        continue;
      }
      a.timer -= dt;
      if (a.state === 'walk') {
        const d = Math.hypot(a.target.x - p.x, a.target.z - p.z);
        if (d < 1.2 || a.timer < 0) { this.setState(a, Math.random() < 0.6 && a.actions.eat ? 'eat' : 'idle'); a.timer = rr(5, 14); }
        else this.walk(a, dt, 1);
      } else if (a.timer < 0) {
        if (a.actions.walk || c.amble) { this.pickTarget(a); this.setState(a, 'walk'); a.timer = 25; }
        else a.timer = 10;
      }
    }
  }

  walk(a, dt, mul) {
    this.setState(a, 'walk');
    const p = a.holder.position;
    // never stay pressed against a fence or a tree: if it barely moved for 2.5 s, choose somewhere else
    a.stuckT = (a.stuckT || 0) + dt; a.stuckP ??= p.clone();
    if (a.stuckT > 2.5) { if (a.stuckP.distanceTo(p) < 0.25 * a.speed * mul * 2.5 + 0.05) { this.pickTarget(a); a.heading += rr(-1.5, 1.5); } a.stuckT = 0; a.stuckP.copy(p); }
    const want = Math.atan2(a.target.x - p.x, a.target.z - p.z);
    let dh = want - a.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    a.heading += THREE.MathUtils.clamp(dh, -1.2 * dt, 1.2 * dt);
    const sp = a.speed * mul * dt * (Math.abs(dh) > 1.2 ? 0.3 : 1);
    let nx = p.x + Math.sin(a.heading) * sp, nz = p.z + Math.cos(a.heading) * sp;
    // the whole body stays clear of trees, rocks and models (not just the middle of it)
    for (const c of colliders) { const d = Math.hypot(nx - c.x, nz - c.z), r = c.r + a.radius * 0.95 + 0.15; if (d < r && d > 1e-4) { nx = c.x + (nx - c.x) / d * r; nz = c.z + (nz - c.z) / d * r; } }
    for (const c of animalBlockers) { const d = Math.hypot(nx - c.x, nz - c.z), r = c.r + a.radius; if (d < r) { const n = d > 1e-4 ? 1 / d : 1; nx = c.x + (nx - c.x) * n * r; nz = c.z + (nz - c.z) * n * r; a.stuckT = 9; } }
    // and two animals never walk through each other
    for (const b of this.list) { if (b === a || !b.holder.visible) continue; const bp = b.holder.position, d = Math.hypot(nx - bp.x, nz - bp.z), r = (a.radius + b.radius) * 0.8; if (d < r && d > 1e-4) { nx = bp.x + (nx - bp.x) / d * r; nz = bp.z + (nz - bp.z) / d * r; } }
    if (!isFinite(nx) || !isFinite(nz)) { this.pickTarget(a); return; }
    if (heightAt(nx, nz) < WATER_Y + 0.1 && !a.cfg.float) { this.pickTarget(a); return; }
    p.set(nx, this.groundY(a, nx, nz), nz);
    a.holder.rotation.y = a.heading;
    if (a.actions.walk) a.actions.walk.timeScale = mul;
  }

  // The Nile crocodile only moves when nobody is looking at it.
  croc(a, dt, player, viewDir) {
    const p = a.holder.position;
    tmpV.set(p.x - player.x, 0, p.z - player.z);
    const dist = tmpV.length(); tmpV.normalize();
    const looking = viewDir.x * tmpV.x + viewDir.z * tmpV.z > Math.cos(THREE.MathUtils.degToRad(38));
    a.watched = looking && dist < 60;
    const want = dist < 45 && dist > 7.5 && !a.watched;
    if (want) {
      // aim for the water closest to the player, never leave the channel's west edge
      const tz = THREE.MathUtils.clamp(player.z, a.home.z - 40, a.home.z + 40);
      const tx = Math.max(riverX(tz) - 6, Math.min(player.x, riverX(tz) + 2));
      const heading = Math.atan2(tx - p.x, tz - p.z);
      let dh = heading - a.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      a.heading += THREE.MathUtils.clamp(dh, -0.9 * dt, 0.9 * dt);
      const sp = 0.5 * dt; if (a.actions.walk) a.actions.walk.timeScale = 1;
      p.x += Math.sin(a.heading) * sp; p.z += Math.cos(a.heading) * sp;
      p.y = this.groundY(a, p.x, p.z);
      a.holder.rotation.y = a.heading;
      a.freeze = false; a.moved = (a.moved || 0) + sp;
    } else a.freeze = true;
  }
}
