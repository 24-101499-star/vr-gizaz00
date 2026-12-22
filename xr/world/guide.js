// Field guide page (desktop): species list, turntable 3D viewer, details — same layout as Wildlife Reimagine.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { SPECIES } from './data.js';
import { ANIMAL_CFG } from './animals.js';

export class Guide {
  constructor(gltfs, quests, getMode) {
    this.gltfs = gltfs; this.q = quests; this.getMode = getMode;
    this.list = document.getElementById('guideList'); this.detail = document.getElementById('guideDetail');
    this.host = document.getElementById('viewer');
    this.cur = 'lion'; this.r = null; this.active = false;
  }

  initRenderer() {
    if (this.r) return;
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.0;
    this.r.shadowMap.enabled = true;
    this.host.prepend(this.r.domElement);
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
    this.scene.add(new THREE.HemisphereLight(0xf2ead6, 0x2a2a22, 1.6));
    const key = new THREE.DirectionalLight(0xfff2dc, 2.6); key.position.set(3, 6, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    const c = key.shadow.camera; c.left = -6; c.right = 6; c.top = 6; c.bottom = -6; this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xc99862, 1.2); rim.position.set(-4, 3, -5); this.scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.scene.add(floor);
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.rot = 0.6; this.zoom = 1; this.clock = new THREE.Clock();
    let drag = null;
    const el = this.r.domElement;
    el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, r: this.rot }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (drag) this.rot = drag.r + (e.clientX - drag.x) * 0.01; });
    el.addEventListener('pointerup', () => { drag = null; });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = THREE.MathUtils.clamp(this.zoom * (1 + e.deltaY * 0.001), 0.55, 1.8); }, { passive: false });
    new ResizeObserver(() => this.resize()).observe(this.host);
  }

  resize() { if (!this.r) return; const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  open(id) {
    this.initRenderer(); this.active = true;
    if (id) this.cur = id;
    this.renderList(); this.show(this.cur); this.resize();
    const loop = () => { if (!this.active) return; this.frame(); requestAnimationFrame(loop); };
    loop();
  }
  close() { this.active = false; }

  renderList() {
    const rec = this.q.state.rec;
    this.list.innerHTML = Object.entries(SPECIES).map(([id, s], i) => `
      <button data-id="${id}" class="${id === this.cur ? 'on' : ''}"><span class="c">GZ-${String(i + 1).padStart(2, '0')}</span>
      <span><b>${s.name}</b><small>${s.status}</small></span><i class="lock ${rec.includes(id) ? 'got' : ''}" title="${rec.includes(id) ? 'Recorded' : 'Not yet recorded'}"></i></button>`).join('');
    this.list.querySelectorAll('button').forEach((b) => b.onclick = () => { this.cur = b.dataset.id; this.renderList(); this.show(this.cur); });
  }

  show(id) {
    const s = SPECIES[id], rec = this.q.state.rec.includes(id), research = this.getMode() === 'research';
    this.detail.innerHTML = `
      <div class="k">IUCN · ${s.status}</div>
      <h3>${s.name}</h3>
      <div class="lat"><em>${s.latin}</em><i>${rec ? 'Recorded in the garden' : 'Not yet recorded — find it and hold Q'}</i></div>
      <p>${research ? s.research : s.visitor}</p>
      <div class="stats"><div><small>LENGTH</small><b>${s.stats[0]}</b></div><div><small>HEIGHT</small><b>${s.stats[1]}</b></div><div><small>WEIGHT</small><b>${s.stats[2]}</b></div></div>
      <h5>Diet</h5><p>${s.diet}</p>
      <h5>Habitat</h5><p>${s.habitat}</p>
      <h5>In the garden</h5><p>${s.where}</p>
      <div class="ar"><a class="btn" href="${s.page}">Open the ${s.name.split(' ').pop().toLowerCase()} page · AR</a></div>`;
    // model
    while (this.pivot.children.length) this.pivot.remove(this.pivot.children[0]);
    this.mixer = null;
    const gl = this.gltfs[id]; if (!gl) return;
    const m = SkeletonUtils.clone(gl.scene); m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const cfg = ANIMAL_CFG[id];
    if (gl.animations.length) {
      this.mixer = new THREE.AnimationMixer(m);
      const c = gl.animations.find((a) => a.name === (cfg.clips.idle || cfg.clips.eat || cfg.clips.walk)) || gl.animations[0];
      this.mixer.clipAction(c).play(); this.mixer.update(0.01);
    }
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m, true), size = box.getSize(new THREE.Vector3());
    const k = 2.4 / Math.max(size.x, size.y, size.z);
    m.scale.setScalar(k); m.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
    m.rotation.y = cfg.yaw;
    const holder = new THREE.Group(); holder.add(m); this.pivot.add(holder);
    this.h = size.y * k;
  }

  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.mixer) this.mixer.update(dt);
    this.pivot.rotation.y = this.rot; this.rot += dt * 0.12;
    const d = 5.2 * this.zoom; this.cam.position.set(0, (this.h || 1.2) * 0.62 + d * 0.18, d); this.cam.lookAt(0, (this.h || 1.2) * 0.45, 0);
    this.r.render(this.scene, this.cam);
  }
}
