import { groundAt } from './player.js';
// Diegetic field label: when the visitor points at an animal, a large card unfolds in the garden
// beside it — close (≈1.5 m), at eye height, turned to face you, with a thin line back to the animal.
// It does not follow your head: it stays put while you read and eases into place only if you move away.
// Used on screens and in the headset; the mixed-reality window gets its own copy (mrCard).
import * as THREE from 'three';
import { SPECIES, ROUTES, PERSONA } from './data.js';
import { roundRect, wrap, FONT_B, FONT_S } from './ui3d.js';

const INK = '#eef1ec', SOFT = 'rgba(238,241,236,0.78)', DIM = 'rgba(238,241,236,0.56)', MINT = '#b8ffcf';
const STATUS = { 'Least Concern': '#7fd49a', 'Near Threatened': '#d8d46a', Vulnerable: '#f2b705', Endangered: '#ff8a4c', 'Critically Endangered': '#ff5a5a' };
const ZONE = { lion: 'savannah', giraffe: 'savannah', zebra: 'savannah', cheetah: 'savannah', ostrich: 'savannah', hippo: 'wetlands', crocodile: 'wetlands', flamingo: 'wetlands', elephant: 'canopy', 'white-rhino': 'canopy', rhino: 'canopy' };

export function drawSpeciesCard(canvas, id, { recorded = false, dist = null, research = false, kids = false, xr = false, mr = false } = {}) {
  const sp = SPECIES[id], pe = PERSONA[id] || {}; const g = canvas.getContext('2d'); const W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);
  // dark glass, high contrast
  g.fillStyle = 'rgba(10,22,17,0.93)'; roundRect(g, 0, 0, W, H, 44); g.fill();
  const sh = g.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(255,255,255,0.10)'); sh.addColorStop(0.4, 'rgba(255,255,255,0.0)'); g.fillStyle = sh; roundRect(g, 0, 0, W, H, 44); g.fill();
  g.strokeStyle = 'rgba(184,255,207,0.45)'; g.lineWidth = 3; roundRect(g, 2, 2, W - 4, H - 4, 43); g.stroke();
  const P = 56; let y = 84;
  // kicker: experience + listening
  const z = ZONE[id], r = z && ROUTES[z];
  g.font = `600 30px ${FONT_B}`; g.fillStyle = MINT;
  g.fillText(r ? `VR EXPERIENCE 0${r.n} · ${r.short.toUpperCase()}` : 'GIZA ZOO · FIELD LABEL', P, y);
  // status pill (right)
  const st = sp.status || '', sc = STATUS[st] || '#cccccc';
  g.font = `700 28px ${FONT_B}`; const sw = g.measureText(st).width + 44;
  g.fillStyle = sc + '33'; roundRect(g, W - P - sw, y - 34, sw, 46, 23); g.fill(); g.strokeStyle = sc; g.lineWidth = 2.5; roundRect(g, W - P - sw, y - 34, sw, 46, 23); g.stroke();
  g.fillStyle = sc; g.fillText(st, W - P - sw + 22, y - 1);
  // name: the animal's own name first, then the species
  y += 92; g.fillStyle = INK; g.font = `700 84px ${FONT_S}`; g.fillText(sp.name, P, y, W - P * 2);
  y += 52; g.fillStyle = SOFT; g.font = `italic 400 38px ${FONT_B}`; g.fillText(sp.latin, P, y);
  if (pe.nick) { const lw = g.measureText(sp.latin).width; g.font = `600 36px ${FONT_B}`; g.fillStyle = MINT; g.fillText(`·  Meet ${pe.nick}`, P + lw + 18, y); }
  // stat chips
  y += 34; const labels = ['Length', 'Height', 'Weight'], cw = (W - P * 2 - 32) / 3;
  sp.stats.forEach((v, i) => {
    const x = P + i * (cw + 16);
    g.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(g, x, y, cw, 104, 22); g.fill();
    g.fillStyle = DIM; g.font = `600 26px ${FONT_B}`; g.fillText(labels[i].toUpperCase(), x + 24, y + 38);
    g.fillStyle = INK; g.font = `700 44px ${FONT_B}`; g.fillText(v, x + 24, y + 86, cw - 40);
  });
  // story: first person for children, field notes for researchers
  y += 160; g.fillStyle = INK; g.font = `${kids ? 'italic ' : ''}400 38px ${FONT_B}`;
  y = wrap(g, research ? sp.research : pe.story ? '“' + pe.story + '”' : sp.visitor, P, y, W - P * 2, 52, 4);   // visitors hear the animal's own mini-story
  // facts
  const row = (k, v) => { g.font = `600 28px ${FONT_B}`; g.fillStyle = MINT; g.fillText(k, P, y); g.fillStyle = SOFT; g.font = `400 31px ${FONT_B}`; g.fillText(v, P + 150, y, W - P * 2 - 150); y += 46; };
  y += 4;
  if (pe.feed) row('FEEDING', pe.feed);
  if (!research && pe.trait) row('LIKES', pe.trait); else row('EATS', sp.diet);
  row('FROM', pe.origin || sp.habitat);
  // footer action
  const fy = H - 52; g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(P, fy - 50, W - P * 2, 2);
  g.font = `600 32px ${FONT_B}`; g.fillStyle = recorded ? MINT : INK;
  const act = mr ? 'Trigger: place on your floor · Grip: next · Stick: turn / size' : recorded ? '✓ Recorded in your field journal' : (xr ? 'Hold the trigger to record' : 'Hold Q (or the mouse) to record');
  g.fillText(act, P, fy);
  if (dist != null) { g.fillStyle = DIM; g.textAlign = 'right'; g.fillText(`🔊  ${Math.round(dist)} m away`, W - P, fy); g.textAlign = 'left'; }
}

export class AnimalCard {
  constructor(G, scene) {
    this.G = G;
    this.canvas = document.createElement('canvas'); this.canvas.width = 1200; this.canvas.height = 1010;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const w = 0.8, h = w * this.canvas.height / this.canvas.width;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.mesh.renderOrder = 30; this.mesh.visible = false; this.h = h;
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    this.line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xb8ffcf, transparent: true, opacity: 0, depthTest: false, fog: false, toneMapped: false }));
    this.line.renderOrder = 29; this.line.frustumCulled = false; this.line.visible = false;
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: 0xb8ffcf, transparent: true, opacity: 0, depthTest: false, fog: false, toneMapped: false }));
    this.dot.renderOrder = 29; this.dot.visible = false;
    scene.add(this.mesh, this.line, this.dot);
    this.animal = null; this.dwell = 0; this.hold = 0; this.alpha = 0; this.key = ''; this.anchor = new THREE.Vector3(); this.placed = false;
    this.lastCall = {};
    this._h = new THREE.Vector3(); this._t = new THREE.Vector3(); this._d = new THREE.Vector3();
  }

  // where the card should sit: between you and the animal, a little to the right and just below eye level
  target(out) {
    const cam = this.G.camera, h = cam.getWorldPosition(this._h), a = this.animal.holder.position;
    const d = this._d.set(a.x - h.x, 0, a.z - h.z); if (d.lengthSq() < 1e-4) d.set(0, 0, -1); d.normalize();
    const xr = this.G.player.xr, dist = xr ? 0.92 : 1.15, side = xr ? 0.4 : 0.52;
    out.copy(h).addScaledVector(d, dist); out.x += -d.z * side; out.z += d.x * side; out.y = Math.max(h.y - (xr ? 0.1 : 0.05), groundAt(out.x,out.z) + this.h / 2 + 0.25);
    return out;
  }

  update(dt, hover) {
    const G = this.G, P = G.player;
    const blocked = G.paused || (P.xr && (G.xrui.board.visible || G.xrui.wrist.visible)) || G.mr?.on;
    const a = !blocked && hover?.userData.kind === 'animal' ? hover.userData.animal : null;
    if (a && a === this.animal) { this.dwell += dt; this.hold = 2.8; }
    else if (a) { if (this.animal && this.alpha > 0.2) { this.dwell = 0.25; } else this.dwell = 0; this.animal = a; this.placed = false; this.hold = 2.8; }
    else this.hold -= dt;
    const want = this.animal && this.dwell > 0.3 && this.hold > 0;
    if (want && !this.placed) {
      this.target(this.anchor); this.mesh.position.copy(this.anchor); this.placed = true; this.scaleK = 0.86;
      // the animal answers once when you first look at it
      const id = this.animal.id, now = performance.now();
      if (!this.lastCall[id] || now - this.lastCall[id] > 9000) { this.lastCall[id] = now; G.sound.call(this.animal); this.animal.nextCall = 20 + Math.random() * 20; }
      G.sound.ui('hover');
      G.sound.narrate?.(this.animal.id, G.mode);
    }
    if (want) {
      // ease back into reach if the visitor walked away; otherwise stay still so it can be read
      this.target(this._t);
      if (this._t.distanceTo(this.mesh.position) > 0.35) this.mesh.position.lerp(this._t, Math.min(1, dt * 3));
      const id = this.animal.id, rec = G.quests.state.rec.includes(id), dist = Math.round(this.animal.near || 0);
      const key = id + '|' + rec + '|' + G.mode + '|' + P.xr;
      this._redraw = (this._redraw || 0) + dt;
      if (key !== this.key || (this._redraw > 1 && dist !== this.lastDist)) {
        this._redraw = 0; this.key = key; this.lastDist = dist;
        drawSpeciesCard(this.canvas, id, { recorded: rec, dist, research: G.mode === 'research', kids: G.mode === 'kids', xr: P.xr }); this.tex.needsUpdate = true;
      }
    }
    this.alpha += ((want ? 1 : 0) - this.alpha) * Math.min(1, dt * (want ? 7 : 4));
    if (!want && this.alpha < 0.01) { if (this.hold <= 0) this.animal = null; this.placed = false; }
    const vis = this.alpha > 0.01;
    this.mesh.visible = this.line.visible = this.dot.visible = vis;
    if (!vis) return;
    const head = G.camera.getWorldPosition(this._h);
    this.mesh.lookAt(head.x, this.mesh.position.y, head.z);
    this.scaleK = (this.scaleK || 1) + (1 - (this.scaleK || 1)) * Math.min(1, dt * 8);
    this.mesh.scale.setScalar(this.scaleK); this.mesh.updateMatrixWorld();
    this.mesh.material.opacity = this.alpha;
    // leader line from the card's lower-left corner to the animal's shoulder
    if (this.animal) {
      const a = this.animal, p = this.line.geometry.attributes.position;
      const corner = this._t.set(-0.4, -this.h / 2, 0).applyMatrix4(this.mesh.matrixWorld);
      const tip = this._d.copy(a.holder.position); tip.y += a.dims.y * 0.75;
      p.setXYZ(0, corner.x, corner.y, corner.z); p.setXYZ(1, tip.x, tip.y, tip.z); p.needsUpdate = true;
      this.dot.position.copy(tip);
    }
    this.line.material.opacity = 0.7 * this.alpha; this.dot.material.opacity = 0.9 * this.alpha;
  }
}

// a fixed card beside the mixed-reality window (passthrough), redrawn per animal
export function makeMRCard() {
  const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 1010;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9 * 1010 / 1200), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
  mesh.renderOrder = 30;
  mesh.userData.draw = (id) => { drawSpeciesCard(canvas, id, { mr: true }); tex.needsUpdate = true; };
  return mesh;
}
