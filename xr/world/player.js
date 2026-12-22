// The visitor: desktop first-person controls, Meta Quest controllers, smooth walk,
// snap turn, teleport arc, collisions, ground following and the lantern in hand.
import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { heightAt, WATER_Y, HALF } from './terrain.js';
import { colliders } from './flora.js';
import { walkSurfaces } from './props.js';

export function groundAt(x, z) {
  let h = heightAt(x, z);
  for (const s of walkSurfaces) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) h = Math.max(h, s.y);
  return h;
}
function onDeck(x, z) { return walkSurfaces.some((s) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1); }
export function walkable(x, z) {
  if (Math.abs(x) > HALF - 24 || Math.abs(z) > HALF - 24) return false;
  if (onDeck(x, z)) return true;
  return heightAt(x, z) > WATER_Y - 0.15;   // ankle-deep is fine, the channel is not
}

export class Player {
  constructor(renderer, scene, camera, gltfLoader) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.rig = new THREE.Group(); this.rig.name = 'rig';
    this.rig.add(camera); scene.add(this.rig);
    this.yaw = 0; this.pitch = 0; this.eye = 1.65;
    this.keys = new Set(); this.stamina = 1; this.stance = 'walking';
    this.enabled = false; this.locked = false; this.drag = null;
    this.viewDir = new THREE.Vector3(0, 0, -1);
    this.ray = new THREE.Raycaster(); this.ray.far = 40;
    this.listeners = {};
    this.controllers = []; this.hands = {};
    this.teleport = { active: false, valid: false, point: new THREE.Vector3() };
    this.lanternOn = false;
    this.animalRadius = [];
    this.initDesktop();
    this.initXR();
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach((f) => f(...a)); }

  get pos() { return this.rig.position; }
  get xr() { return this.renderer.xr.isPresenting; }

  setPose(x, z, yaw) {
    const x0 = x, z0 = z;
    if (!isFinite(x) || !isFinite(z)) { console.warn('setPose: bad coords', x, z); return; }
    if (!isFinite(yaw)) yaw = 0;
    // never spawn inside a lamp post, tree or bench
    for (let k = 0; k < 6; k++) for (const c of colliders) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), r = c.r + 0.9; if (d < r) { const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0; x = c.x + nx * r; z = c.z + nz * r; } }
    if (!isFinite(x) || !isFinite(z)) { x = x0; z = z0; }
    let gy = groundAt(x, z); if (!isFinite(gy)) gy = 0;
    this.rig.position.set(x, gy, z); this.yaw = yaw; this.pitch = 0; this.lastGood = this.rig.position.clone();
    if (this.xr) { this.rig.rotation.y = yaw; } else this.applyLook();
  }
  applyLook() { this.rig.rotation.set(0, this.yaw, 0); this.camera.rotation.set(this.pitch, 0, 0); this.camera.position.set(0, this.eye, 0); }

  // ---------------------------------------------------------------- desktop
  initDesktop() {
    const el = this.renderer.domElement;
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.code;
      if (!this.keys.has(k)) this.emit('keydown', k, e);
      this.keys.add(k);
      if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.emit('keyup', e.code); });
    addEventListener('blur', () => this.keys.clear());
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.xr) return;
      if (e.pointerType === 'mouse' && el.requestPointerLock && !this.locked && !this.noLock) {
        const p = el.requestPointerLock(); if (p && p.catch) p.catch(() => { this.noLock = true; });
      }
      if (this.locked) { if (e.button === 0) this.emit('primary', true); return; }
      this.drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch, moved: 0 };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.enabled || this.xr) return;
      if (this.locked) { this.yaw -= e.movementX * 0.0022; this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0022, -1.35, 1.35); return; }
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y; this.drag.moved += Math.abs(dx) + Math.abs(dy);
      this.yaw = this.drag.yaw - dx * 0.0042; this.pitch = THREE.MathUtils.clamp(this.drag.pitch - dy * 0.0036, -1.35, 1.35);
    });
    el.addEventListener('pointerup', (e) => {
      if (this.locked) { if (e.button === 0) this.emit('primary', false); return; }
      if (this.drag && this.drag.moved < 6) { this.emit('primary', true); setTimeout(() => this.emit('primary', false), 30); }
      this.drag = null;
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === el;
      if (was && !this.locked && this.enabled && !this.xr) this.emit('unlock');
    });
  }

  // ---------------------------------------------------------------- XR
  initXR() {
    const r = this.renderer, factory = new XRControllerModelFactory(gltfLoader);
    const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    for (let i = 0; i < 2; i++) {
      const c = r.xr.getController(i);
      const line = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0xc99862, transparent: true, opacity: 0.8 }));
      line.scale.z = 6; line.name = 'laser'; c.add(line);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: 0xece4d0 }));
      dot.visible = false; this.scene.add(dot); c.userData.dot = dot;
      c.addEventListener('connected', (e) => { c.userData.src = e.data; c.userData.hand = e.data.handedness; this.hands[e.data.handedness] = c; });
      c.addEventListener('disconnected', () => { if (c.userData.hand) delete this.hands[c.userData.hand]; c.userData.src = null; });
      c.addEventListener('selectstart', () => this.emit('xrselect', c, true));
      c.addEventListener('selectend', () => this.emit('xrselect', c, false));
      c.addEventListener('squeezestart', () => this.emit('xrsqueeze', c, true));
      c.addEventListener('squeezeend', () => this.emit('xrsqueeze', c, false));
      this.rig.add(c);
      const grip = r.xr.getControllerGrip(i);
      grip.add(factory.createControllerModel(grip));
      this.rig.add(grip); c.userData.grip = grip;
      this.controllers.push(c);
    }
    // teleport arc + landing ring
    const N = 30; this.arcPts = new Float32Array(N * 3);
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(this.arcPts, 3));
    this.arc = new THREE.Line(ag, new THREE.LineDashedMaterial({ color: 0xc99862, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.9 }));
    this.arc.frustumCulled = false; this.arc.visible = false; this.scene.add(this.arc);
    this.land = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 40), new THREE.MeshBasicMaterial({ color: 0xc99862, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    this.land.rotation.x = -Math.PI / 2; this.land.visible = false; this.scene.add(this.land);
    this.fade = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false }));
    this.fade.renderOrder = 999; this.camera.add(this.fade);

    r.xr.addEventListener('sessionstart', () => {
      this.camera.position.set(0, 0, 0); this.camera.rotation.set(0, 0, 0);
      this.rig.rotation.set(0, this.yaw, 0);
      this.stickPrev = { turn: 0, tele: false, btn: {} }; this.turnCooldown = 0;
      this.emit('xrstart');
    });
    r.xr.addEventListener('sessionend', () => { this.applyLook(); this.arc.visible = this.land.visible = false; this.emit('xrend'); });
    this.stickPrev = { turn: 0, tele: false, btn: {} };
  }

  haptic(c, strength = 0.5, ms = 60) {
    const g = c?.userData?.src?.gamepad; const a = g?.hapticActuators?.[0];
    if (a?.pulse) a.pulse(strength, ms); else if (g?.vibrationActuator?.playEffect) g.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength });
  }

  axes(c) { const g = c?.userData?.src?.gamepad; if (!g) return [0, 0]; const a = g.axes; const x = a.length >= 4 ? a[2] : a[0], y = a.length >= 4 ? a[3] : a[1]; return [Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0]; }
  button(c, i) { return !!c?.userData?.src?.gamepad?.buttons?.[i]?.pressed; }

  // world-space direction the visitor is looking at
  updateView() {
    if (this.xr) {
      // Viewer pose is in XR reference-space coordinates, not world coordinates.
      // Apply the rig rotation exactly once (the XR ArrayCamera is parentless).
      const xr = this.renderer.xr;
      const frame = xr.getFrame();
      const space = xr.getReferenceSpace();
      const pose = frame && space ? frame.getViewerPose(space) : null;
      if (pose) {
        const q = pose.transform.orientation;
        this.headQuaternion ||= new THREE.Quaternion();
        this.rigQuaternion ||= new THREE.Quaternion();
        this.headQuaternion.set(q.x, q.y, q.z, q.w);
        this.rig.getWorldQuaternion(this.rigQuaternion);
        this.viewDir.set(0, 0, -1).applyQuaternion(this.headQuaternion).applyQuaternion(this.rigQuaternion);
      } else {
        this.camera.getWorldDirection(this.viewDir);
      }
      if (Math.hypot(this.viewDir.x, this.viewDir.z) > 0.05) {
        this.flatView ||= new THREE.Vector3();
        this.flatView.set(this.viewDir.x, 0, this.viewDir.z).normalize();
      }
    } else {
      this.camera.getWorldDirection(this.viewDir);
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    // never let a bad frame leave the visitor at NaN
    const rp = this.rig.position;
    if (!isFinite(rp.x + rp.y + rp.z)) { if (this.lastGood) rp.copy(this.lastGood); else rp.set(0, 0, 54); }
    else (this.lastGood ||= new THREE.Vector3()).copy(rp);
    if (!this.enabled) return;
    this.updateView();
    let mx = 0, mz = 0, speed = 2.2;
    if (this.xr) {
      const L = this.hands.left || this.controllers.find(c => c.userData.src?.handedness === "left"), R = this.hands.right || this.controllers.find(c => c.userData.src?.handedness === "right");
      const [lx, ly] = this.axes(L); const [rx, ry] = this.axes(R);
      // Left stick is the only locomotion stick. Right stick is reserved for
      // snap-turning and the deliberate point-and-release teleport gesture.
      const magnitude = Math.hypot(lx, ly);
      if (magnitude > 0.15) {
        const strength = Math.min(1, (magnitude - 0.15) / 0.85);
        mx = lx / magnitude * strength; mz = ly / magnitude * strength;
      }

      this.turnCooldown = Math.max(0, (this.turnCooldown || 0) - dt);
      const turnDirection = Math.abs(rx) > 0.72 ? Math.sign(rx) : 0;
      if (turnDirection && !this.stickPrev.turn && this.turnCooldown <= 0) {
        this.snapTurn(turnDirection > 0 ? -Math.PI / 6 : Math.PI / 6);
        this.haptic(R, 0.22, 45);
        this.turnCooldown = 0.28;
      }
      this.stickPrev.turn = turnDirection || (Math.abs(rx) < 0.28 ? 0 : this.stickPrev.turn);

      const teleportHeld = !!R && ry < -0.68;
      if (teleportHeld) this.aimTeleport(R);
      else {
        if (this.stickPrev.tele) this.doTeleport();
        this.arc.visible = this.land.visible = false;
        this.teleport.valid = false;
      }
      this.stickPrev.tele = teleportHeld;
      // face buttons: 4 = X/A, 5 = Y/B
      for (const [hand, c] of Object.entries(this.hands)) for (const b of [4, 5]) {
        const k = hand + b, p = this.button(c, b);
        if (p && !this.stickPrev.btn[k]) this.emit('xrbutton', hand, b === 4 ? 'lower' : 'upper', c);
        this.stickPrev.btn[k] = p;
      }
      const g = L?.userData?.src?.gamepad; if (g && g.buttons[3]?.pressed) speed = 3.4; // thumbstick click = hurry
      this.stance = speed > 3 ? 'hurrying' : 'walking';
    } else {
      const k = this.keys;
      if (k.has('KeyW') || k.has('ArrowUp')) mz -= 1; if (k.has('KeyS') || k.has('ArrowDown')) mz += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1; if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
      const moving = mx || mz;
      if ((k.has('ShiftLeft') || k.has('ShiftRight')) && moving && this.stamina > 0.05) { speed = 5.2; this.stamina = Math.max(0, this.stamina - dt * 0.16); this.stance = 'hurrying'; }
      else if (k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyC')) { speed = 1.1; this.stance = 'sneaking'; this.stamina = Math.min(1, this.stamina + dt * 0.12); }
      else { this.stance = moving ? 'walking' : 'standing'; this.stamina = Math.min(1, this.stamina + dt * 0.1); }
      this.applyLook();
    }
    if (mx || mz) {
      const f = new THREE.Vector3(this.viewDir.x, 0, this.viewDir.z);
      if (f.lengthSq() < 0.0025) { if (this.xr && this.flatView) f.copy(this.flatView); else f.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
      f.normalize();
      const r = new THREE.Vector3(-f.z, 0, f.x);
      const len = Math.min(1, Math.hypot(mx, mz));
      const dir = f.multiplyScalar(-mz).add(r.multiplyScalar(mx)).normalize().multiplyScalar(speed * len * dt);
      this.tryMove(dir.x, dir.z);
    }
    // follow the ground smoothly (steps, boardwalks)
    const gy = groundAt(this.pos.x, this.pos.z);
    this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 12);
    // screens only: a gentle walking sway and a wider view when hurrying (never in the headset)
    if (!this.xr) {
      const mv = (mx || mz) ? speed : 0;
      this.bobT = (this.bobT || 0) + mv * dt * 3.3;
      this.bobA = (this.bobA || 0) + (Math.min(1, mv / 3) - (this.bobA || 0)) * Math.min(1, dt * 6);
      const bob = Math.sin(this.bobT) * 0.028 * this.bobA, sway = Math.cos(this.bobT * 0.5) * 0.016 * this.bobA;
      this.camera.position.set(sway, this.eye + bob, 0);
      this.camera.rotation.z = sway * 0.2;
      const tf = 70 + (speed > 4 && (mx || mz) ? 6 : 0);
      if (Math.abs(this.camera.fov - tf) > 0.02) { this.camera.fov += (tf - this.camera.fov) * Math.min(1, dt * 5); this.camera.updateProjectionMatrix(); }
    }
    if (this.fade.material.opacity > 0) this.fade.material.opacity = Math.max(0, this.fade.material.opacity - dt * 3);
  }

  tryMove(dx, dz) {
    const p = this.pos; let nx = p.x + dx, nz = p.z + dz;
    const pr = 0.35;
    for (const c of colliders) {
      const ddx = nx - c.x, ddz = nz - c.z, d = Math.hypot(ddx, ddz), r = c.r + pr;
      if (d < r && d > 1e-4) { nx = c.x + ddx / d * r; nz = c.z + ddz / d * r; }
    }
    for (const a of this.animalRadius) {
      const ddx = nx - a.holder.position.x, ddz = nz - a.holder.position.z, d = Math.hypot(ddx, ddz), r = a.radius * 0.8 + pr;
      if (d < r && d > 1e-4 && !a.cfg.float && a.id !== 'flamingo') { nx = a.holder.position.x + ddx / d * r; nz = a.holder.position.z + ddz / d * r; }
    }
    if (walkable(nx, nz)) { p.x = nx; p.z = nz; }
    else if (walkable(nx, p.z)) p.x = nx;
    else if (walkable(p.x, nz)) p.z = nz;
  }

  snapTurn(a) {
    // rotate the rig around the head position so the visitor turns in place
    const head = new THREE.Vector3(); this.camera.getWorldPosition(head);
    this.rig.rotation.y += a; this.yaw = this.rig.rotation.y;
    const after = new THREE.Vector3(); this.rig.updateMatrixWorld(true); this.camera.getWorldPosition(after);
    this.rig.position.x += head.x - after.x; this.rig.position.z += head.z - after.z;
  }

  aimTeleport(c) {
    if (!c) return;
    const o = new THREE.Vector3(), q = new THREE.Quaternion();
    c.getWorldPosition(o); c.getWorldQuaternion(q);
    const v = new THREE.Vector3(0, 0, -1).applyQuaternion(q).multiplyScalar(9);
    const g = -9.8; let hit = null; const p = o.clone();
    for (let i = 0; i < 30; i++) {
      const t = i * 0.05;
      p.set(o.x + v.x * t, o.y + v.y * t + 0.5 * g * t * t, o.z + v.z * t);
      this.arcPts.set([p.x, p.y, p.z], i * 3);
      if (!hit && p.y < groundAt(p.x, p.z)) { hit = p.clone(); for (let j = i + 1; j < 30; j++) this.arcPts.set([p.x, p.y, p.z], j * 3); break; }
    }
    this.arc.geometry.attributes.position.needsUpdate = true; this.arc.computeLineDistances();
    this.arc.visible = true;
    const ok = hit && walkable(hit.x, hit.z) && hit.distanceTo(this.pos) < 14 && !colliders.some((cc) => Math.hypot(cc.x - hit.x, cc.z - hit.z) < cc.r + 0.3);
    this.teleport.valid = !!ok;
    if (hit) { this.teleport.point.copy(hit); this.land.position.set(hit.x, groundAt(hit.x, hit.z) + 0.03, hit.z); this.land.visible = true; }
    this.land.material.color.set(ok ? 0xc99862 : 0xb35a40); this.arc.material.color.set(ok ? 0xc99862 : 0xb35a40);
  }

  doTeleport() {
    this.arc.visible = this.land.visible = false;
    if (!this.teleport.valid) return;
    const head = new THREE.Vector3(); this.camera.getWorldPosition(head);
    const off = new THREE.Vector3(head.x - this.pos.x, 0, head.z - this.pos.z);
    const p = this.teleport.point;
    this.pos.set(p.x - off.x, groundAt(p.x, p.z), p.z - off.z);
    this.fade.material.opacity = 1;
    this.haptic(this.hands.right, 0.3, 40);
    this.emit('teleport');
  }

  // pointer ray: desktop = screen centre, VR = given controller
  setRay(controller) {
    if (controller) {
      const m = controller.matrixWorld; this.ray.ray.origin.setFromMatrixPosition(m);
      this.ray.ray.direction.set(0, 0, -1).transformDirection(m);
    } else this.ray.setFromCamera({ x: 0, y: 0 }, this.camera);
    return this.ray;
  }
}
