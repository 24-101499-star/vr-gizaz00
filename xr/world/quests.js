// The story: record animals, clean the Nile, wake the seed circle, light three lanterns, then the night.
import * as THREE from 'three';
import { heightAt, riverX, WATER_Y, BRIDGE_Z, PLAZA, KOPJE, LAKE } from './terrain.js';
import { lanterns } from './props.js';
import { SPECIES, ROUTES, INFO_POINTS, STORY } from './data.js';
import { rr } from './flora.js';

const SAVE = 'gz-last-lantern-v1';
const SAVANNAH = ['lion', 'giraffe', 'zebra', 'cheetah', 'ostrich'];
export const SEED_CENTER = { x: -7.6, z: -51 };

export function placeName(x, z) {
  if (z > 52) return ['The 1891 Gate', 'gate'];
  if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 9) return ['The Fish Lake', 'wetlands'];
  if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < 22) return ['Kiosk Plaza', 'plaza'];
  if (Math.hypot(x - 24, z + 100) < 20) return ['Elephant Yard', 'canopy'];
  if (Math.hypot(x + 24, z + 100) < 18) return ['Rhino Paddock', 'canopy'];
  if (x > riverX(z) - 26) return [z < -30 ? 'Flamingo Shallows' : z > 0 ? 'Papyrus Bank' : 'The Nile Bridge', 'wetlands'];
  if (x < -24) return [Math.hypot(x - KOPJE.x, z - KOPJE.z) < 16 ? 'The Kopje' : z > 20 ? 'Cheetah Rise' : 'Savannah Plain', 'savannah'];
  if (z < -34) return [Math.hypot(x - SEED_CENTER.x, z - SEED_CENTER.z) < 12 ? 'The Old Banyan' : 'Shaded Avenues', 'canopy'];
  return ['Carriage Road', 'plaza'];
}

export class Quests {
  constructor(game) {
    this.g = game; // { scene, env, animals, sound, ui, assets, propsRoot, player }
    this.state = { rec: [], picked: [], deposited: 0, seeds: false, lit: [], seen: [] };
    this.interactables = [];
    this.bag = 0;
    this.time = 0;
    this.infoDwell = 0;
    this.infoSpoken = false;
    this.infoCandidate = null;
    this.infoLastPosition = null;
    this.load();
  }

  load() { try { const s = JSON.parse(localStorage.getItem(SAVE)); if (s) Object.assign(this.state, s); } catch (e) {} }
  save() { try { localStorage.setItem(SAVE, JSON.stringify(this.state)); } catch (e) {} }
  hasSave() { const s = this.state; return s.rec.length || s.lit.length || s.deposited || s.seeds; }
  reset() { this.state = { rec: [], picked: [], deposited: 0, seeds: false, lit: [], seen: [] }; this.save(); }

  routeDone(r) {
    const s = this.state;
    if (r === 'savannah') return s.rec.filter((id) => SAVANNAH.includes(id)).length >= 3;
    if (r === 'wetlands') return s.deposited >= this.bottles.length;
    if (r === 'canopy') return s.seeds;
  }

  objective() {
    if(this.g.freeDay)return {text:'Your tree at the 1891 gate · G for memories',goal:{x:4.7,z:49}};
    const so = this.g.story?.objective(); if (so) return so;
    const s = this.state;
    if (s.lit.length === 3) return { text: 'The garden is awake. Walk it by lantern light.', goal: null };
    for (const r of ['savannah', 'wetlands', 'canopy']) {
      if (s.lit.includes(r)) continue;
      const L = lanterns.find((l) => l.route === r);
      if (this.routeDone(r)) return { text: `Experience 0${ROUTES[r].n} · light the ${ROUTES[r].short.toLowerCase()} lantern`, goal: L, route: r };
    }
    // suggest the nearest unfinished habitat
    const p = this.g.player.pos; let best = null;
    const targets = { savannah: { x: -50, z: -6 }, wetlands: { x: riverX(-12) - 18, z: -12 }, canopy: SEED_CENTER };
    for (const r in targets) { if (s.lit.includes(r) || this.routeDone(r)) continue; const d = Math.hypot(targets[r].x - p.x, targets[r].z - p.z); if (!best || d < best.d) best = { r, d }; }
    if (!best) return { text: 'Light the lanterns', goal: null };
    const r = best.r;
    let extra = '';
    if (r === 'savannah') extra = ` (${s.rec.filter((id) => SAVANNAH.includes(id)).length}/3)`;
    if (r === 'wetlands') extra = ` (${s.deposited}/${this.bottles.length})`;
    return { text: `Experience 0${ROUTES[r].n} · ${ROUTES[r].task}${extra}`, goal: targets[r], route: r };
  }

  // the story replaces the old errands: no bottles, seeds or lantern tasks in the way
  storyMode() {
    const hide = new Set([...this.bottles, ...this.seeds, this.basket, this.sapling].filter(Boolean));
    for (const o of hide) { o.visible = false; o.userData.noCull = true; }
    for (const l of lanterns) { if (l.ring) l.ring.visible = false; }
    const lg = new Set(lanterns.map((l) => l.group));
    this.interactables = this.interactables.filter((o) => !hide.has(o) && !lg.has(o));
  }

  // ---------------------------------------------------------------- build
  build() {
    const { scene, assets } = this.g;
    // scan ring under the animal being recorded
    this.scanRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uP: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: `varying vec2 vUv; uniform float uP, uT;
        void main(){ vec2 d = vUv-0.5; float a = atan(d.x, d.y)/6.2831853+0.5;
          float on = step(a, uP); vec3 c = mix(vec3(0.84,0.78,0.63), vec3(0.79,0.6,0.38), on);
          float al = mix(0.35 + 0.15*sin(uT*4.0), 0.95, on);
          gl_FragColor = vec4(c, al); }`,
    }));
    this.scanRing.rotation.x = -Math.PI / 2; this.scanRing.visible = false; this.scanRing.renderOrder = 5;
    scene.add(this.scanRing);

    // animals are interactable
    for (const a of this.g.animals.list) { a.holder.userData.kind = 'animal'; a.holder.userData.animal = a; this.interactables.push(a.holder); }

    // bottles in the Nile
    const bt = assets.bottle;
    this.bottles = [];
    const spots = [[8, -6.5], [-2, -7.5], [-14, -5.8], [-22, -8.5], [-31, -9.5], [-37, -7]];
    spots.forEach(([z, off], i) => {
      const b = bt.clone(true); b.scale.setScalar(1.6);
      const x = riverX(z) + off;
      b.position.set(x, WATER_Y - 0.02, z); b.rotation.set(Math.PI / 2 - 0.15, rr(0, 6), 0);
      b.userData = { kind: 'bottle', idx: i, label: 'Plastic bottle', bob: rr(0, 6) };
      b.traverse((c) => { if (c.isMesh) { c.material = c.material.clone(); c.userData.root = b; } });
      if (this.state.picked.includes(i)) b.visible = false;
      scene.add(b); this.bottles.push(b); this.interactables.push(b);
    });
    // basket
    this.basket = this.g.propsRoot.getObjectByName('basket');
    if (this.basket) { this.basket.userData = { kind: 'basket', label: 'Rescue basket' }; this.interactables.push(this.basket); }

    // seed circle
    this.seeds = [];
    const sm = new THREE.SphereGeometry(0.16, 18, 12);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const x = SEED_CENTER.x + Math.cos(a) * 2.2, z = SEED_CENTER.z + Math.sin(a) * 2.2;
      const mat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, emissive: 0xffc070, emissiveIntensity: 0.15, roughness: 0.6 });
      const s = new THREE.Mesh(sm, mat); s.position.set(x, heightAt(x, z) + 0.2, z);
      s.userData = { kind: 'seed', idx: i, label: 'Seed', base: s.position.y };
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.34, 32), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.4, depthWrite: false }));
      halo.rotation.x = -Math.PI / 2; halo.position.set(x, heightAt(x, z) + 0.03, z); scene.add(halo); s.userData.halo = halo;
      scene.add(s); this.seeds.push(s); this.interactables.push(s);
    }
    this.seedGame = { phase: this.state.seeds ? 'done' : 'idle', seq: [], step: 0, t: 0 };
    this.sapling = assets.banyan_b.clone(true); this.sapling.position.set(SEED_CENTER.x, heightAt(SEED_CENTER.x, SEED_CENTER.z), SEED_CENTER.z);
    this.sapling.scale.setScalar(this.state.seeds ? 0.22 : 0.0001); this.sapling.visible = this.state.seeds;
    scene.add(this.sapling);

    // lanterns
    for (const l of lanterns) {
      l.group.userData = { kind: 'lantern', route: l.route, label: `${ROUTES[l.route].short} lantern` };
      l.group.traverse((c) => { if (c.isMesh) c.userData.root = l.group; });
      this.interactables.push(l.group);
      if (this.state.lit.includes(l.route)) this.lightLantern(l, true);
    }

    // info circles
    this.rings = [];
    const ringMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: `varying vec2 vUv; uniform float uT; void main(){ float r = length(vUv-0.5)*2.0;
        float ring = smoothstep(0.9,0.93,r)*smoothstep(0.99,0.96,r);
        float pulse = smoothstep(0.0,0.06, abs(fract(r*1.2 - uT*0.35)-0.5) ) ;
        float fill = (1.0-r)*0.18*(0.6+0.4*sin(uT*2.0));
        vec3 c = vec3(1.0,0.8,0.5); float a = ring*0.55+fill*0.8; gl_FragColor = vec4(c*a, a); }`,
    });
    this.ringMat = ringMat;
    for (const p of INFO_POINTS) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), ringMat);
      m.rotation.x = -Math.PI / 2; m.position.set(p.x, Math.max(heightAt(p.x, p.z), p.id === 'depth' ? WATER_Y + 0.65 : -9) + 0.05, p.z);
      m.renderOrder = 3; scene.add(m); this.rings.push({ p, m });
    }

    // the egret for the finale
    this.egret = assets.egret.clone(true);
    this.egret.traverse((c) => { if (c.isMesh) { c.material = c.material.clone(); c.material.emissive = new THREE.Color(0xfff2d0); c.material.emissiveIntensity = 0.6; c.castShadow = true; } });
    this.egret.scale.setScalar(1.6); this.egret.visible = false; scene.add(this.egret);
    this.wings = [this.egret.getObjectByName('WingL'), this.egret.getObjectByName('WingR')];
    if (this.state.lit.length === 3) this.startNight(true);
  }

  // ---------------------------------------------------------------- actions
  record(a) {
    const id = a.id; const first = !this.state.rec.includes(id);
    if (first) { this.state.rec.push(id); this.save(); }
    this.g.sound.ui('shutter'); this.g.sound.call(a);
    const sp = SPECIES[id];
    this.g.ui.toast(first ? 'Recorded · field guide updated' : 'Already in your field guide', sp.name, this.g.mode === 'research' ? sp.research : sp.visitor);
    if(first && this.state.rec.length===10){
      this.g.sound.ui('success');
      this.g.ui.toast('10 / 10 species recorded','Field guide complete', this.g.player.xr?'Open the guide to review your discoveries.':this.g.story?.flags?.final?'Press J for the final pages or G to review your visit and leave.':'Press G for your collection or follow the compass to finish the story.');
    }
    if (!this.g.story && first && SAVANNAH.includes(id) && this.routeDone('savannah') && this.state.rec.filter((x) => SAVANNAH.includes(x)).length === 3) this.routeComplete('savannah');
    this.g.ui.refresh();
  }

  use(obj, controller) {
    const d = obj.userData;
    if (d.kind === 'bottle') {
      if (!obj.visible) return;
      obj.visible = false; this.bag++; this.state.picked.push(d.idx); this.save();
      this.g.sound.ui('pickup'); this.g.player.haptic(controller, 0.4, 50);
      this.g.ui.toast('In your bag', 'Plastic bottle', `Carry it to the rescue basket at the bridge. ${this.bag} in the bag.`);
    } else if (d.kind === 'basket') {
      if (!this.bag) { this.g.ui.sub('The basket waits. Find the plastic floating in the channel.', 3); return; }
      this.state.deposited += this.bag; this.bag = 0; this.save();
      this.g.sound.ui('success'); this.g.player.haptic(controller, 0.7, 120);
      if (this.routeDone('wetlands')) this.routeComplete('wetlands');
      else this.g.ui.toast('River rescue', `${this.state.deposited} of ${this.bottles.length} cleared`, 'Keep going — and keep an eye on the far bank.');
    } else if (d.kind === 'seed') this.seedInput(d.idx, controller);
    else if (d.kind === 'lantern') {
      const l = lanterns.find((x) => x.route === d.route);
      if (l.lit) return;
      if (!this.routeDone(d.route)) { this.g.sound.ui('error'); this.g.ui.sub(`The wick won't take. ${ROUTES[d.route].task}.`, 3.5); return; }
      this.lightLantern(l); this.state.lit.push(d.route); this.save();
      try { localStorage.setItem('garden-' + ['savannah', 'wetlands', 'canopy'].indexOf(d.route), 'yes'); } catch (e) {}
      this.g.player.haptic(controller, 1, 200);
      const n = this.state.lit.length;
      this.g.ui.toast(`Lantern ${n} of 3`, ROUTES[d.route].name, n < 3 ? 'The light holds. Two habitats still need you.'.replace('Two', n === 1 ? 'Two' : 'One') : STORY.outro);
      if (n === 3) this.startNight();
      else this.g.env.setHour(this.g.env.target + 0.75);
    }
    this.g.ui.refresh();
  }

  routeComplete(r) {
    this.g.sound.ui('success');
    this.g.ui.toast(`VR Experience 0${ROUTES[r].n} · task complete`, ROUTES[r].name, ROUTES[r].done);
    this.g.ui.sub(ROUTES[r].done, 4);
  }

  lightLantern(l, instant = false) {
    l.lit = true;
    this.g.sound.ui('lantern');
    if (!instant) this.g.garden?.release(l.x, l.z, 14, 4);
    l.anim = instant ? 1 : 0;
  }

  // ---- seed circle (memory game)
  startSeeds() {
    const sg = this.seedGame; if (sg.phase !== 'idle') return;
    sg.seq = []; for (let i = 0; i < 4; i++) { let n; do { n = Math.floor(Math.random() * 5); } while (n === sg.seq[i - 1]); sg.seq.push(n); }
    sg.phase = 'show'; sg.step = 0; sg.t = -1.2;
    this.g.ui.sub('Watch the seeds. Then touch them in the same order.', 4);
  }
  seedInput(i, controller) {
    const sg = this.seedGame;
    if (sg.phase === 'idle') { this.startSeeds(); return; }
    if (sg.phase !== 'input') return;
    this.flash(i); this.g.sound.ui('seed', i); this.g.player.haptic(controller, 0.3, 40);
    if (sg.seq[sg.step] === i) {
      sg.step++;
      if (sg.step === sg.seq.length) { sg.phase = 'grow'; sg.t = 0; this.state.seeds = true; this.save(); this.sapling.visible = true; this.routeComplete('canopy'); }
    } else { this.g.sound.ui('error'); this.g.ui.sub('Not that one. Watch again.', 2.5); sg.phase = 'show'; sg.step = 0; sg.t = -1.6; }
  }
  flash(i) { const s = this.seeds[i]; s.userData.flash = 1; }

  // ---- the night
  startNight(instant = false) {
    const env = this.g.env;
    env.setHour(19.8, instant);
    this.night = { t: instant ? 99 : 0 };
    if (!instant) {
      this.g.ui.sub(STORY.outro, 6);
      this.g.garden?.release(PLAZA.x, PLAZA.z - 4, 40, 22);
      // fireflies gather into an egret over the plaza
      const geo = env.fireflies.geometry, n = geo.attributes.target.count, pts = [];
      this.egret.updateMatrixWorld(true);
      const tmp = new THREE.Vector3();
      this.egret.traverse((c) => { if (c.isMesh) { const p = c.geometry.attributes.position; for (let i = 0; i < p.count; i++) { tmp.fromBufferAttribute(p, i).applyMatrix4(c.matrixWorld); pts.push(tmp.clone()); } } });
      const center = new THREE.Vector3(0, 13, PLAZA.z - 6);
      const tgt = geo.attributes.target;
      for (let i = 0; i < n; i++) {
        const p = pts[Math.floor(Math.random() * pts.length)].clone().multiplyScalar(6.5 / 1.6);
        tgt.setXYZ(i, center.x + p.x, center.y + p.y, center.z + p.z);
      }
      tgt.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt, hover, scanning) {
    this.time += dt; const t = this.time;
    this.ringMat.uniforms.uT.value = t;
    for (const b of this.bottles) if (b.visible) { b.userData.bob += dt; b.position.y = WATER_Y - 0.02 + Math.sin(b.userData.bob * 1.3) * 0.03; b.rotation.z = Math.sin(b.userData.bob * 0.7) * 0.3; }
    // hover glow on small objects
    for (const o of [...this.bottles, ...this.seeds]) {
      const on = hover && (hover === o);
      o.traverse((c) => { if (c.isMesh && c.material.emissive) c.material.emissiveIntensity = THREE.MathUtils.lerp(c.material.emissiveIntensity, on ? 0.9 : (o.userData.kind === 'seed' ? 0.15 : 0), dt * 8); });
    }
    // lantern lighting animation
    for (const l of lanterns) {
      if (!l.lit) { l.ring.material.opacity = 0.35 + 0.25 * Math.sin(t * 2.5) * (this.routeDone(l.route) ? 1 : 0.3); continue; }
      l.anim = Math.min(1, (l.anim ?? 1) + dt * 0.5);
      const fl = 0.92 + 0.08 * Math.sin(t * 13 + l.x) * Math.sin(t * 7.3);
      l.glass.emissiveIntensity = 3.2 * l.anim * fl;
      l.light.intensity = (8 + 24 * (this.g.env.night || 0)) * l.anim * fl;
      l.halo.material.opacity = (0.35 + 0.55 * (this.g.env.night || 0)) * l.anim;
      l.ring.material.opacity = 0.15;
    }
    // seed game
    const sg = this.seedGame;
    for (const s of this.seeds) {
      const f = s.userData.flash || 0; s.userData.flash = Math.max(0, f - dt * 1.6);
      const lit = sg.phase === 'done' || sg.phase === 'grow' ? 0.7 + 0.3 * Math.sin(t * 2 + s.userData.idx) : f;
      s.material.emissiveIntensity = Math.max(s.material.emissiveIntensity * 0.9, 0.12 + lit * 3);
      s.position.y = s.userData.base + Math.sin(t * 1.5 + s.userData.idx) * 0.03 + f * 0.12;
      s.userData.halo.material.opacity = 0.25 + lit * 0.6;
    }
    if (sg.phase === 'idle' && !this.state.seeds && !this.g.story) { const p = this.g.player.pos; if (Math.hypot(p.x - SEED_CENTER.x, p.z - SEED_CENTER.z) < 5.5) this.startSeeds(); }
    if (sg.phase === 'show') {
      sg.t += dt;
      if (sg.t > 0.85) { sg.t = 0; if (sg.step < sg.seq.length) { this.flash(sg.seq[sg.step]); this.g.sound.ui('seed', sg.seq[sg.step]); sg.step++; } else { sg.phase = 'input'; sg.step = 0; this.g.ui.sub('Your turn.', 2); } }
    }
    if (sg.phase === 'grow') { sg.t += dt; const k = Math.min(1, sg.t / 5); this.sapling.scale.setScalar(0.0001 + 0.22 * (1 - Math.pow(1 - k, 3))); if (k >= 1) sg.phase = 'done'; }

    // night sequence
    const env = this.g.env;
    if (this.night) {
      const N = this.night; N.t += dt;
      const fm = env.fireflies.material.uniforms;
      if (N.t < 99) {
        env.fireflyBoost = THREE.MathUtils.clamp((N.t - 3) / 3, 0, 1);
        fm.uForm.value = THREE.MathUtils.smoothstep(N.t, 8, 14) * (1 - THREE.MathUtils.smoothstep(N.t, 20, 25));
        if (N.t > 19 && !this.egret.visible) { this.egret.visible = true; this.egretT = 0; this.g.ui.sub('Abu Qerdan. The cattle egret that follows the farmers along the Nile.', 6); }
      } else { fm.uForm.value = 0; env.fireflyBoost = 0; this.egret.visible = true; this.egretT ??= 0; }
    }
    if (this.egret.visible) {
      this.egretT = (this.egretT || 0) + dt;
      const a = this.egretT * 0.12, R = 34;
      const x = Math.cos(a) * R, z = PLAZA.z - 30 + Math.sin(a) * R * 1.4, y = 15 + Math.sin(a * 2) * 3;
      const vx = x - this.egret.position.x, vz = z - this.egret.position.z;
      this.egret.position.set(x, y, z);
      if (Math.abs(vx) + Math.abs(vz) > 1e-5) this.egret.rotation.set(0, Math.atan2(-vz, vx), Math.sin(a * 2) * 0.15);
      const flap = Math.sin(this.egretT * 6) * 0.7;
      if (this.wings[0]) this.wings[0].rotation.x = flap; if (this.wings[1]) this.wings[1].rotation.x = -flap;
    }

    // entering one of the three VR experiences
    const p = this.g.player.pos;
    const zone = placeName(p.x, p.z)[1];
    if (zone !== this.zone) {
      this.zone = zone;
      if (ROUTES[zone] && !this.state.lit.includes(zone) && this.g.player.enabled && !this.g.story) {
        const R = ROUTES[zone];
        this.g.ui.toast(`VR Experience 0${R.n} of 03`, R.name, this.routeDone(zone) ? R.done : `${R.task}. ${R.hint}`);
      }
    }
    // info circles
    let inside = null;
    for (const r of this.rings) { const d = Math.hypot(p.x - r.p.x, p.z - r.p.z); r.m.visible = d < 70; if (d < 2.4) inside = r.p; }
    if (inside !== this.currentInfo) {
      this.currentInfo = inside;
      this.infoCandidate = inside?.id || null;
      this.infoDwell = 0;
      this.infoSpoken = false;
      if (inside) { if (!this.state.seen.includes(inside.id)) { this.state.seen.push(inside.id); this.save(); } this.g.sound.ui('hover'); }
      this.g.ui.info(inside);
    }

    // A marked place becomes an audio-guide stop: the visitor must settle for
    // a moment inside the circle, rather than merely walking through it.
    if (inside) {
      const last = this.infoLastPosition || (this.infoLastPosition = new THREE.Vector2(p.x, p.z));
      const speed = dt > 0 ? Math.hypot(p.x - last.x, p.z - last.y) / dt : 0;
      last.set(p.x, p.z);
      this.infoDwell = speed < 0.14 ? this.infoDwell + dt : 0;
      if (!this.infoSpoken && this.infoDwell >= 1.15) {
        const description = this.g.mode === 'research' ? inside.research : inside.visitor;
        this.infoSpoken = this.g.sound.narrateText(inside.title, description, this.g.mode);
      }
    } else {
      this.infoDwell = 0;
      this.infoSpoken = false;
      this.infoCandidate = null;
      this.infoLastPosition = null;
    }

    // scan ring follows the hovered animal
    const a = hover?.userData?.kind === 'animal' ? hover.userData.animal : null;
    if (a) {
      this.scanRing.visible = true; const hp = a.holder.position;
      this.scanRing.position.set(hp.x, Math.max(heightAt(hp.x, hp.z), WATER_Y) + 0.06, hp.z);
      this.scanRing.scale.setScalar(Math.max(a.dims.x, a.dims.z) * 0.62 + 0.4);
      this.scanRing.material.uniforms.uP.value = scanning; this.scanRing.material.uniforms.uT.value = t;
    } else this.scanRing.visible = false;
  }
}
