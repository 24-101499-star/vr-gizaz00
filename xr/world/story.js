import {farewell as finishWalk, welcome, wave, remember, flock} from './goodbye.js';
// "The Keeper's Key" — the story layer over the open garden.
// Three acts (= the three VR experiences): 01 Eiffel's bridge (clear starry night, power cut, the hippo),
// 02 the coral grotto (torch, eye-shine, the cheetah mother), 03 dawn under the banyans (the elephant, the key).
// Am Saber, the night keeper (Microsoft Rocketbox avatar, MIT), walks with the visitor and talks.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, riverX, WATER_Y, BRIDGE_Z } from './terrain.js';
import { colliders } from './flora.js';
import { walkSurfaces } from './props.js';
import { groundAt, walkable } from './player.js';
import { LINES } from './story_lines.js';
import { glowTex } from './garden.js';
import { ANIMAL_CFG, animalBlockers } from './animals.js';
import { SPECIES } from './data.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// ---------------------------------------------------------------- places
const BX0 = riverX(BRIDGE_Z) - 17, BX1 = riverX(BRIDGE_Z) + 11, BMID = (BX0 + BX1) / 2, DECK = 1.13;   // banks at ~0.17 (west) and ~0.60 (east)
export const GROTTO = { x: -45, z: 40, door: { x: -45, z: 46.4 } };      // entrance faces +z
const MOTHER = { x: -45.6, z: 38.8 }, CUB = { x: -46.5, z: 37.7 };   // open floor of the grotto, clear of the coral pillars
const ELEPHANT = { x: 19, z: -97 };
const GATE = { x: 0, z: 58 };

export const ACTS = {
  bridge: { n: 1, title: "Eiffel's Bridge", kicker: 'VR Experience 01 of 03' },
  grotto: { n: 2, title: 'The Coral Grotto', kicker: 'VR Experience 02 of 03' },
  dawn: { n: 3, title: 'Dawn under the Banyans', kicker: 'VR Experience 03 of 03' },
};

// ================================================================ the keeper
class Keeper {
  constructor(story, gl) {
    this.s = story; this.G = story.G;
    this.root = new THREE.Group(); this.root.name = 'saber';
    this.model = SkeletonUtils.clone(gl.scene);
    this.model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 0.6; } });
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.acts = {};
    for (const n of ['idle', 'walk', 'talk', 'talk2', 'point']) { const c = gl.animations.find((a) => a.name === n); if (c) this.acts[n] = this.mixer.clipAction(c); }
    this.cur = null; this.play('idle', 0);
    this.head = this.model.getObjectByName('Bip01_Head');
    this.neck = this.model.getObjectByName('Bip01_Neck');
    this.lfoot = this.model.getObjectByName('Bip01_L_Foot'); this.rfoot = this.model.getObjectByName('Bip01_R_Foot');
    this.pelvis = this.model.getObjectByName('Bip01_Pelvis');
    this.strideSpeed = this.measureGait(gl);
    this.pos = this.root.position; this.heading = 0; this.speed = 0;
    this.mode = 'stay'; this.path = []; this.waitFor = 4; this.look = null; this.lookW = 0;
    this.voice = new THREE.PositionalAudio(this.G.sound.listener); this.voice.setRefDistance(2.6); this.voice.setRolloffFactor(1.2);
    (this.head || this.root).add(this.voice);
    this.opacity = 1;
  }
  // He no longer walks on screen (he moves between stations out of sight), so no gait is needed.
  measureGait() { this.fwdAxis = 'z'; return 1.0; }
  play(name, fade = 0.35) {
    const a = this.acts[name]; if (!a || this.cur === a) return;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a; this.curName = name;
  }
  place(x, z, heading) { this.pos.set(x, groundAt(x, z), z); this.heading = heading; this.root.rotation.y = heading; this.path = []; this.mode = 'stay'; }
  goTo(points, mode = 'lead', waitFor = 4.5) { this.path = points.map((p) => V(p[0] ?? p.x, 0, p[1] ?? p.z)); this.mode = mode; this.waitFor = waitFor; }
  stay(lookAtPlayer = true) { this.path = []; this.mode = 'stay'; this.lookPlayer = lookAtPlayer; }
  follow() { this.mode = 'stay'; this.path = []; }
  arrived() { return this.path.length === 0; }

  say(id, onEnd) {
    const text = LINES[id]; if (!text) return;
    this.G.ui.sub(text, Math.max(3, text.length * 0.068));
    const buf = this.s.voices[id];
    const dur = buf ? buf.duration : text.length * 0.066;
    this.talkT = dur + 0.3;
    if (buf && this.G.sound.enabled) {
      if (this.voice.isPlaying) this.voice.stop();
      this.voice.setBuffer(buf); this.voice.setVolume(1.15); this.voice.play();
      const mg = this.G.sound.musicGain; if (mg && this.G.sound.musicOn) { mg.gain.setTargetAtTime(0.16, this.G.sound.ctx.currentTime, 0.25); clearTimeout(this._dk); this._dk = setTimeout(() => mg.gain.setTargetAtTime(0.5, this.G.sound.ctx.currentTime, 0.8), dur * 1000); }
    }
    clearTimeout(this._end); if (onEnd) this._end = setTimeout(onEnd, (dur + 0.35) * 1000);
    return dur;
  }

  update(dt, playerPos, playerMoving) {
    const P = playerPos; const p = this.pos;
    // He never walks in front of you. When he has somewhere to be, he goes there while you are
    // not looking (out of view and a few metres away), so you simply find him waiting at the next spot.
    if (this.path.length) {
      const dest = this.path[this.path.length - 1];
      const cam = this.G.camera; const vd = this.G.player.viewDir || V(0, 0, -1);
      const unseen = (q) => { const dx = q.x - P.x, dz = q.z - P.z, d = Math.hypot(dx, dz) || 1; const vl = Math.hypot(vd.x, vd.z) || 1; return (dx * vd.x + dz * vd.z) / (d * vl) < 0.35 || d > 40; };
      const dPlayer = Math.hypot(P.x - p.x, P.z - p.z), dDest = Math.hypot(P.x - dest.x, P.z - dest.z);
      if (Math.hypot(dest.x - p.x, dest.z - p.z) < 0.6) { this.path = []; this.onArrive && this.onArrive(); }
      if (this.path.length && this.mode !== 'exit' && unseen(p) && dPlayer > 4 && dDest > 3 && (unseen(dest) || dDest > 14)) {   // far away at night, nobody notices
        p.x = dest.x; p.z = dest.z; p.y = groundAt(p.x, p.z); this.path = [];
        this.heading = Math.atan2(P.x - p.x, P.z - p.z); this.root.rotation.y = this.heading;
        this.onArrive && this.onArrive();
      }
      void cam;
    }
    this.speed = 0;
    const dp = Math.hypot(P.x - p.x, P.z - p.z);
    // turn (on the spot, slowly) to face the visitor
    if (this.lookPlayer !== false && dp < 12) { const wantH = Math.atan2(P.x - p.x, P.z - p.z); const d = angDiff(wantH, this.heading); if (Math.abs(d) > 0.6 || this.turning) { this.turning = Math.abs(d) > 0.1; this.heading += clamp(d, -1.0 * dt, 1.0 * dt); } }
    p.y = lerp(p.y, groundAt(p.x, p.z), Math.min(1, dt * 10));
    this.root.rotation.y = this.heading;
    // animation: walk scaled to real speed; talk gestures when standing and speaking
    this.talkT = Math.max(0, (this.talkT || 0) - dt);
    if (this.pointT > 0) { this.pointT -= dt; this.play('point', 0.45); }
    else if (this.talkT > 0) this.play('talk', 0.5);
    else this.play('idle', 0.6);
    this.mixer.update(dt);
    // head turns toward what he is talking about (after the mixer)
    const lookAt = this.look || (dp < 8 ? V(P.x, P.y + 1.6, P.z) : null);
    this.lookW = lerp(this.lookW, lookAt ? 1 : 0, Math.min(1, dt * 3));
    if (this.head && lookAt && this.lookW > 0.01) {
      this.root.updateMatrixWorld(true);
      const hp = this.head.getWorldPosition(V(0, 0, 0)); const dir = lookAt.clone().sub(hp);
      const yawRel = clamp(angDiff(Math.atan2(dir.x, dir.z), this.heading), -1.0, 1.0);
      const pitch = clamp(Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), -0.4, 0.35);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch * 0.6 * this.lookW, yawRel * 0.7 * this.lookW, 0, 'YXZ'));
      const parentQ = this.head.parent.getWorldQuaternion(new THREE.Quaternion());
      const worldQ = this.head.getWorldQuaternion(new THREE.Quaternion());
      const turned = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 0).multiply(q).multiply(worldQ);
      // apply the turn in world space, then convert back to the head's local space
      const yawQ = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yawRel * 0.7 * this.lookW);
      const finalW = yawQ.multiply(worldQ);
      this.head.quaternion.copy(parentQ.invert().multiply(finalW));
      void turned;
    }
  }
}

// ================================================================ the story director
export class Story {
  constructor(G, scene) { this.G = G; this.scene = scene; this.voices = {}; this.t = 0; this.act = null; this.step = ''; this.items = []; this.vfx = []; this.storm = 0; this.stormTo = 0; this.power = 1; }

  async load(loader) {
    const base = 'xr/world/assets/models/';
    const [saber, bridge, grotto] = await Promise.all(['saber', 'eiffel_bridge', 'coral_grotto'].map((n) => loader.loadAsync(base + n + '.glb')));
    this.saberGL = saber; this.bridgeGL = bridge; this.grottoGL = grotto;
    // voices load in the background (never block the start)
    const al = new THREE.AudioLoader();
    for (const id of Object.keys(LINES)) al.load(`xr/world/assets/voice/${id}.mp3`, (b) => { this.voices[id] = b; }, undefined, () => {});
  }

  build() {
    const G = this.G, scene = this.scene;
    // --- Eiffel's bridge replaces the plain boardwalk
    G.propsRoot.traverse((o) => { if (o.userData?.bridgeBoard) o.visible = false; });
    const br = this.bridgeGL.scene; br.position.set(BMID, DECK, BRIDGE_Z); br.name = 'eiffel';
    br.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(br); this.bridge = br; this.bridgeBase = br.position.clone();
    // medallion: the khedive's initials on both arches
    const mc = document.createElement('canvas'); mc.width = mc.height = 256; const g = mc.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 20, 128, 128, 128); gr.addColorStop(0, '#d8b26a'); gr.addColorStop(1, '#7a5a24'); g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    g.strokeStyle = '#4a3210'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 110, 0, 7); g.stroke();
    g.fillStyle = '#3d2a0c'; g.font = 'bold 92px serif'; g.textAlign = 'center'; g.fillText('I P', 128, 160); g.font = '34px serif'; g.fillText('★ ★ ★', 128, 214);
    const mt = new THREE.CanvasTexture(mc); mt.colorSpace = THREE.SRGBColorSpace;
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32), new THREE.MeshStandardMaterial({ map: mt, metalness: 0.6, roughness: 0.4 }));
      m.position.set(BMID + sx * 14.55 - sx * 0.11, DECK + 4.12, BRIDGE_Z); m.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2; scene.add(m);
    }
    // walkable deck + ramps (sloped surfaces handled by groundAt through stepped strips)
    for (let i = walkSurfaces.length - 1; i >= 0; i--) { const s = walkSurfaces[i]; if (s.z0 < BRIDGE_Z && s.z1 > BRIDGE_Z && s.x1 > BMID) walkSurfaces.splice(i, 1); }
    walkSurfaces.push({ x0: BX0, x1: BX1, z0: BRIDGE_Z - 1.05, z1: BRIDGE_Z + 1.05, y: DECK });
    const ramp = (xFrom, xTo, yFrom) => { const n = 12; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; const x0 = lerp(xFrom, xTo, t0), x1 = lerp(xFrom, xTo, t1); walkSurfaces.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: BRIDGE_Z - 1.05, z1: BRIDGE_Z + 1.05, y: lerp(DECK, yFrom, (t0 + t1) / 2) }); } };
    ramp(BX0, BX0 - 3.0, DECK - 0.95); ramp(BX1, BX1 + 3.6, DECK - 0.55);
    // railings keep you on the deck
    for (let x = BX0 - 2.8; x <= BX1 + 3.4; x += 0.8) { colliders.push({ x, z: BRIDGE_Z - 1.5, r: 0.38, rail: true }); colliders.push({ x, z: BRIDGE_Z + 1.5, r: 0.38, rail: true }); }

    // --- coral grotto
    const gro = this.grottoGL.scene; gro.position.set(GROTTO.x, heightAt(GROTTO.x, GROTTO.z) - 0.25, GROTTO.z); gro.name = 'grotto';
    gro.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; const m = o.material; m.vertexColors = true; m.roughness = 0.96; m.metalness = 0;
      // coral rock: pores and pits, pale coral / ochre / a little Red Sea pink, mottled in world space
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoral;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCoral = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vCoral;
          float ch3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float cn3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(ch3(i), ch3(i + vec3(1,0,0)), f.x), mix(ch3(i + vec3(0,1,0)), ch3(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(ch3(i + vec3(0,0,1)), ch3(i + vec3(1,0,1)), f.x), mix(ch3(i + vec3(0,1,1)), ch3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
          { float mott = cn3(vCoral * 1.7) * 0.6 + cn3(vCoral * 4.3) * 0.4;
            vec3 coral = mix(vec3(0.50, 0.43, 0.34), vec3(0.70, 0.62, 0.50), mott);
            coral = mix(coral, vec3(0.80, 0.62, 0.55), smoothstep(0.6, 0.85, cn3(vCoral * 0.9 + 7.0)) * 0.4);
            float pore = cn3(vCoral * 9.0) * 0.6 + cn3(vCoral * 23.0) * 0.4; float pit = smoothstep(0.68, 0.9, pore);
            float fine = cn3(vCoral * 27.0);
            diffuseColor.rgb = coral * (1.0 - pit * 0.42) * (0.84 + fine * 0.24); }`);
      };
      m.needsUpdate = true;
    });
    scene.add(gro);
    // wall colliders on an ellipse, open at the door (+z)
    for (let a = 0; a < Math.PI * 2; a += 0.16) { const x = Math.cos(a), z = Math.sin(a); if (z > 0.82 && Math.abs(x) < 0.4) continue; colliders.push({ x: GROTTO.x + x * 5.7, z: GROTTO.z + z * 4.9, r: 0.55 }); }
    for (const [x, z] of [[-3.0, -1.6], [3.2, -0.8], [0.8, -3.4]]) colliders.push({ x: GROTTO.x + x, z: GROTTO.z - z, r: 0.7 });
    animalBlockers.push({ x: GROTTO.x, z: GROTTO.z, r: 6.8 });   // free-roaming animals keep out of the grotto

    // --- the zoo is closed: no visitors anywhere, not even behind the title screen
    for (const p of G.people?.list || []) p.m.visible = false;
    G.quests.interactables = G.quests.interactables.filter((o) => o.userData?.kind !== 'person');
    G.player.animalRadius = G.player.animalRadius.filter((a) => a.id !== 'person');
    // --- the keeper
    this.keeper = new Keeper(this, this.saberGL); scene.add(this.keeper.root);

    // --- torch (flashlight): a spotlight that always exists (no shader recompiles), dark until switched on
    this.torch = new THREE.SpotLight(0xfff1d6, 0, 26, 0.42, 0.55, 1.4);
    this.torch.castShadow = false;   // a second shadow pass would cost too much on Quest
    scene.add(this.torch, this.torch.target);
    const beamG = new THREE.ConeGeometry(1.9, 9, 24, 1, true); beamG.translate(0, -4.5, 0); beamG.rotateX(-Math.PI / 2);
    this.beam = new THREE.Mesh(beamG, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uO: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vec4 w = modelViewMatrix * vec4(position,1.0); vV = -w.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * w; }',
      fragmentShader: 'uniform float uO, uT; varying vec3 vP; varying vec3 vN; varying vec3 vV; float h(vec3 p){ return fract(sin(dot(p, vec3(12.9,78.2,37.7))) * 43758.5); } void main(){ float d = clamp(-vP.z / 9.0, 0.0, 1.0); float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float dust = 0.75 + 0.25 * sin(vP.z * 3.0 + uT * 2.0 + vP.x * 5.0); gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * uO * 0.09 * (1.0 - d) * edge * dust, 1.0); }',
    }));
    this.beam.frustumCulled = false; this.beam.visible = false; scene.add(this.beam);
    // torch in the hand (VR) / held low-right (screens)
    this.torchModel = new THREE.Group();
    const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.2, 12), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, metalness: 0.6, roughness: 0.4 })); tb.rotation.x = Math.PI / 2; this.torchModel.add(tb);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16), new THREE.MeshBasicMaterial({ color: 0xfff3d0 })); lens.position.z = -0.101; lens.rotation.y = Math.PI; this.torchModel.add(lens);
    this.torchModel.visible = false; scene.add(this.torchModel);
    this.hasTorch = false; this.torchOn = false;

    // --- eye-shine sprites (tapetum lucidum) for the cheetahs
    this.eyeMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xe4ffa0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, opacity: 0, toneMapped: false });

    // --- story animals (own copies, so the free-roaming herd is untouched)
    this.mother = this.spawnAnimal('cheetah', 2.0, MOTHER.x, MOTHER.z, Math.PI * 0.08);
    this.cub = this.spawnAnimal('cheetah', 0.95, CUB.x, CUB.z, -0.5);
    this.hippo = this.spawnAnimal('hippo', 3.6, BMID + 1.5, BRIDGE_Z - 7.5, Math.PI, true);
    this.elephant = this.spawnAnimal('elephant', { h: 3.1 }, ELEPHANT.x, ELEPHANT.z, 0.6);
    for (const a of [this.mother, this.cub]) a.eyes = [new THREE.Sprite(this.eyeMat), new THREE.Sprite(this.eyeMat)].map((s) => { s.scale.setScalar(0.18 * (a === this.cub ? 0.7 : 1)); scene.add(s); return s; });
    this.mother.root.visible = this.cub.root.visible = false; this.hippo.root.visible = false; this.elephant.root.visible = false;
    // the story's own animals answer the gaze like any other resident: hover shows the info card, Q records
    this.proxies = [['cheetah', this.mother], ['cheetah', this.cub], ['hippo', this.hippo], ['elephant', this.elephant]].map(([id, an]) => {
      an.root.updateMatrixWorld(true); const sz = new THREE.Box3().setFromObject(an.root).getSize(V(0, 0, 0));
      const px = { id, holder: an.root, dims: sz, cfg: ANIMAL_CFG[id] || {}, near: 99, radius: Math.max(sz.x, sz.z) * 0.45, story: true };
      an.root.userData.kind = 'animal'; an.root.userData.animal = px; this.G.quests.interactables.push(an.root); return px;
    });

    // --- storm dust (VFX): drifting sand around the visitor + low fast streaks
    const N = 2600, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 36; pos[i * 3 + 1] = Math.random() * 9; pos[i * 3 + 2] = (Math.random() - 0.5) * 36; seed[i] = Math.random(); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uO: { value: 0 }, uC: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color(0.86, 0.64, 0.4) }, uLit: { value: 1 } },
      vertexShader: `attribute float seed; uniform float uT; uniform vec3 uC; varying float vA; void main(){
        vec3 p = position; float sp = 6.0 + seed * 9.0;
        p.x = mod(p.x + uT * sp - uC.x + 18.0, 36.0) - 18.0 + uC.x;
        p.z = mod(p.z + uT * sp * 0.35 + sin(uT * 0.7 + seed * 20.0) * 1.5 - uC.z + 18.0, 36.0) - 18.0 + uC.z;
        p.y = mod(p.y + sin(uT * 1.3 + seed * 30.0) * 0.6, 9.0) + uC.y - 1.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float d = -mv.z; vA = smoothstep(1.2, 3.0, d) * (1.0 - smoothstep(12.0, 18.0, d));
        gl_PointSize = clamp((0.8 + seed * 1.6) * 22.0 / max(d, 0.5), 1.0, 5.0); }`,
      fragmentShader: 'uniform float uO, uLit; uniform vec3 uCol; varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c); if (r > 0.5) discard; gl_FragColor = vec4(uCol * uLit, (1.0 - r * 2.0) * uO * vA * 0.8); }',
    }));
    this.dust.frustumCulled = false; this.dust.visible = false; scene.add(this.dust);

    // --- splash (VFX)
    const SN = 420; this.spl = { n: SN, p: new Float32Array(SN * 3), v: new Float32Array(SN * 3), t: -1 };
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(this.spl.p, 3));
    this.splash = new THREE.Points(sg, new THREE.PointsMaterial({ map: glowTex, color: 0xdff0ff, size: 0.18, transparent: true, depthWrite: false, opacity: 0 }));
    this.splash.frustumCulled = false; scene.add(this.splash);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; scene.add(this.ring);

    // --- items you take: torch (act 1), key and lantern (act 3)
    this.items.torch = this.makeItem('torch', this.torchModel.clone(), 0xfff3d0);
    if (G.journal?.gift) { this.items.journal = this.makeItem('journal', G.journal.gift, 0xffd27a, 1); }
    this.items.key = this.makeItem('key', this.makeKey(), 0xe8c070);
    this.items.lantern = this.makeItem('lantern', this.makeLantern(), 0xffc060, 1.5);

    // --- the 1891 photograph (the twist), rendered from the keeper himself in sepia
    this.plaque = this.makePlaque(); this.plaque.visible = false; scene.add(this.plaque);

    // --- plastic washed up on the east bank of the Nile (act 1)
    this.bottles = [];
    { const src = G.quests.bottles?.[0];
      const spots = [[BX1 + 2.2, BRIDGE_Z - 5.5], [BX1 + 4.6, BRIDGE_Z - 8.2], [BX1 + 1.4, BRIDGE_Z - 10.6], [BX1 + 3.2, BRIDGE_Z + 4.8], [BX1 + 5.8, BRIDGE_Z + 7.4]];
      spots.forEach(([x, z], i) => {
        // rebuild from the bottle's meshes (the quest copy carries back-references that can't be cloned)
        const b = new THREE.Group();
        if (src) { src.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(src.matrixWorld).invert(); src.traverse((c) => { if (!c.isMesh) return; const m = new THREE.Mesh(c.geometry, c.material.clone()); m.material.emissive?.setHex(0x203038); m.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld)); b.add(m); }); b.scale.setScalar(src.scale.x); }
        else b.add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0x9fd4e8, transparent: true, opacity: 0.8 })));
        const it = this.makeItem('bottle', b, 0x9fe0ff, 1); it.userData.bottle = i;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.06, 2.6, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x8fe4ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
        beam.position.y = 1.4; it.add(beam);
        const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xbff0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        pin.scale.setScalar(0.55); pin.position.y = 2.8; it.add(pin); it.userData.pin = pin;
        it.position.set(x, groundAt(x, z) + 0.12, z); it.children[0].rotation.set(0, i * 1.3, Math.PI / 2);   // the bottle lies on its side; markers stay upright
        this.bottles.push(it);
      });
      this.binned = 0; }
    // --- a column of light where the story wants you next (seen from far away, in VR too)
    { const bg = new THREE.CylinderGeometry(0.55, 0.9, 14, 24, 1, true); bg.translate(0, 7, 0);
      this.beacon = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uO: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform float uT, uO; varying vec2 vUv; void main(){ float h = vUv.y; float a = (1.0 - h) * (1.0 - h) * (0.55 + 0.45 * sin(h * 18.0 - uT * 3.0)); gl_FragColor = vec4(vec3(1.0, 0.82, 0.45) * a * uO, 1.0); }' }));
      this.beacon.frustumCulled = false; this.beacon.visible = false; scene.add(this.beacon);
      this.beaconRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 48), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      this.beaconRing.rotation.x = -Math.PI / 2; scene.add(this.beaconRing); }
    // --- the portal to the next chapter: a ring of warm light that opens when a chapter is done
    { const pg = new THREE.Group(); pg.visible = false; scene.add(pg); this.portal = pg;
      const gold = new THREE.MeshBasicMaterial({ color: 0xffc56a, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.045, 10, 72), gold); pg.add(ring);
      const dc = document.createElement('canvas'); dc.width = dc.height = 256; const dg = dc.getContext('2d');
      const rg = dg.createRadialGradient(128, 128, 10, 128, 128, 128); rg.addColorStop(0, 'rgba(255,236,190,0.95)'); rg.addColorStop(0.55, 'rgba(255,190,110,0.45)'); rg.addColorStop(1, 'rgba(255,170,80,0)'); dg.fillStyle = rg; dg.fillRect(0, 0, 256, 256);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.12, 48), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); pg.add(disc);
      const sp = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 60 * 3 }, (_, i) => { const k = Math.floor(i / 3), a = k * 2.4; return i % 3 === 0 ? Math.cos(a) * 1.15 : i % 3 === 1 ? Math.sin(a) * 1.15 : 0; }), 3)),
        new THREE.PointsMaterial({ map: glowTex, color: 0xffd99a, size: 0.12, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); pg.add(sp);
      this.portalCv = document.createElement('canvas'); this.portalCv.width = 1024; this.portalCv.height = 256;
      this.portalTex = new THREE.CanvasTexture(this.portalCv); this.portalTex.colorSpace = THREE.SRGBColorSpace;
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map: this.portalTex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); lab.position.y = 1.95; pg.add(lab);
      this.portalParts = { ring, disc, sp, lab }; }
    // --- heartbeat (synth) for the grotto
    this.heart = 0;
  }

  spawnAnimal(id, size, x, z, heading, water = false) {
    const yaw = ANIMAL_CFG[id]?.yaw || 0;
    const gl = this.G.animals.gltfs[id]; const inner = SkeletonUtils.clone(gl.scene);
    inner.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const root = new THREE.Group(); const holder = new THREE.Group(); holder.add(inner); root.add(holder);
    const mixer = gl.animations.length ? new THREE.AnimationMixer(inner) : null; const acts = {};
    if (mixer) for (const c of gl.animations) acts[c.name] = mixer.clipAction(c);
    // normalise size from a resting pose
    const idle = gl.animations.find((c) => c.name === 'Idle') || gl.animations.find((c) => /idle|principal/i.test(c.name) && !/fight/i.test(c.name)) || gl.animations[0];
    if (mixer && idle) { acts[idle.name].play(); mixer.update(0.01); }
    inner.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(inner, true), s = box.getSize(V(0, 0, 0));
    const k = (typeof size === 'object' ? size.h / s.y : size / Math.max(s.x, s.z)); inner.scale.setScalar(k);
    inner.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k).applyAxisAngle(V(0, 1, 0), yaw);
    inner.rotation.y = yaw;
    if (!water && id === 'elephant') {   // never stand inside a tree trunk or a rock
      const rad = size.h ? 1.9 : size * 0.4;
      for (let k = 0; k < 6; k++) for (const c of colliders) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), r = c.r + rad; if (d < r) { const n = d > 1e-3 ? 1 / d : 1; x = c.x + dx * n * r; z = c.z + dz * n * r; } }
    }
    root.position.set(x, water ? WATER_Y - 2.2 : groundAt(x, z), z); root.rotation.y = heading;
    this.scene.add(root);
    const a = { id, root, inner, mixer, acts, cur: idle ? acts[idle.name] : null, dims: s.multiplyScalar(k), head: inner.getObjectByProperty('isBone', true) };
    { let best = null; inner.traverse((o) => { if (!o.isBone || !/head/i.test(o.name) || /end|nub|top/i.test(o.name)) return; if (!best || (/neck/i.test(best.name) && !/neck/i.test(o.name))) best = o; }); if (best) a.head = best; }   // the skull, not the neck
    return a;
  }
  animPlay(a, name, fade = 0.4, once = false) {
    const act = a.acts[name] || Object.entries(a.acts).find(([n]) => n.includes(name) && !(name === 'Idle' && /fight/i.test(n)))?.[1]; if (!act || a.cur === act) return act;
    act.reset().fadeIn(fade).play(); if (once) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; }
    if (a.cur) a.cur.fadeOut(fade); a.cur = act; return act;
  }

  // hold items out between the keeper and the visitor, at hand height
  offerItems(list) {
    const K = this.keeper.pos, P = this.G.player.pos; const dx = P.x - K.x, dz = P.z - K.z, d = Math.hypot(dx, dz) || 1;
    const fx = dx / d, fz = dz / d, sx = -fz, sz = fx; const off = list.length > 1 ? [-0.3, 0.3] : [0];
    list.forEach((k, i) => { const it = this.items[k]; it.visible = true; it.position.set(K.x + fx * 0.6 + sx * off[i], groundAt(K.x, K.z) + 1.05, K.z + fz * 0.6 + sz * off[i]); });
    this.keeper.pointT = 2.5;
  }
  // a small burst of light where you picked something up
  sparkle(at) {
    if (this.spark) { this.scene.remove(this.spark.pts); this.spark.pts.geometry.dispose(); }
    const n = 60, pos = new Float32Array(n * 3), v = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos.set([at.x, at.y + 0.1, at.z], i * 3); const a = Math.random() * 6.28, sp = 0.6 + Math.random() * 1.4; v.set([Math.cos(a) * sp * 0.5, 1.2 + Math.random() * 1.8, Math.sin(a) * sp * 0.5], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex, color: 0xffe6a0, size: 0.12, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    pts.frustumCulled = false; this.scene.add(pts); this.spark = { pts, v, t: 0 };
  }
  makeLantern() {
    const g = new THREE.Group();
    const iron = new THREE.MeshStandardMaterial({ color: 0x1d241f, metalness: 0.6, roughness: 0.45 });
    const glass = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffa53a, emissiveIntensity: 1.6, roughness: 0.1, transparent: true, opacity: 0.85 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.03, 16), iron); base.position.y = 0.015;
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 16, 1, true), glass); gl.position.y = 0.09;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.05, 16), iron); cap.position.y = 0.175;
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.13, 0.006), iron); const a = i * Math.PI / 2; b.position.set(Math.cos(a) * 0.05, 0.09, Math.sin(a) * 0.05); g.add(b); }
    g.add(base, gl, cap); g.position.y = -0.1; return g;
  }
  makeKey() {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 0.9, roughness: 0.3 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 8, 24), m); ring.position.y = 0.09; g.add(ring);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 8), m); g.add(shaft);
    for (const y of [-0.05, -0.065]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.01, 0.008), m); b.position.set(0.016, y, 0); g.add(b); }
    g.scale.setScalar(1.6); return g;
  }
  makeItem(kind, obj, glowColor, scale = 1) {
    const g = new THREE.Group(); obj.visible = true; obj.scale.multiplyScalar(scale); g.add(obj);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: glowColor, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.6 })); halo.scale.setScalar(0.55); g.add(halo);
    g.userData = { kind: 'story', item: kind }; g.visible = false; this.scene.add(g);
    this.G.quests.interactables.push(g); return g;
  }
  makePlaque() {
    const G = this.G, W = 512, H = 640;
    const c = document.createElement('canvas'); c.width = W; c.height = H + 150; const g = c.getContext('2d');
    // render the keeper alone, in the pose of an old studio portrait
    try {
      const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.6)); const dl = new THREE.DirectionalLight(0xffffff, 2.4); dl.position.set(1, 2, 2); sc.add(dl);
      const m = SkeletonUtils.clone(this.saberGL.scene); sc.add(m);
      const mx = new THREE.AnimationMixer(m); const idle = this.saberGL.animations.find((a) => a.name === 'idle'); if (idle) { mx.clipAction(idle).play(); mx.update(1.2); }
      const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 20); cam.position.set(0.15, 1.35, 3.4); cam.lookAt(0, 1.05, 0);
      const rt = new THREE.WebGLRenderTarget(W, H); const r = G.renderer; const prev = r.getRenderTarget(), xr = r.xr.enabled; r.xr.enabled = false;
      sc.background = new THREE.Color(0x9a9a9a); r.setRenderTarget(rt); r.render(sc, cam); const px = new Uint8Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(prev); r.xr.enabled = xr; rt.dispose();
      const im = g.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = ((H - 1 - y) * W + x) * 4, o = (y * W + x) * 4; let l = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
        l = Math.pow(l, 0.9) * (0.9 + Math.random() * 0.18); const v = 1 - Math.hypot(x / W - 0.5, y / H - 0.5) * 1.1;
        l *= clamp(v + 0.3, 0, 1);
        im.data[o] = clamp(l * 255 * 1.07, 0, 255); im.data[o + 1] = clamp(l * 255 * 0.86, 0, 255); im.data[o + 2] = clamp(l * 255 * 0.62, 0, 255); im.data[o + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    } catch (e) { g.fillStyle = '#6b5a40'; g.fillRect(0, 0, W, H); }
    // scratches + caption card
    g.strokeStyle = 'rgba(255,240,210,0.18)'; for (let i = 0; i < 26; i++) { g.lineWidth = Math.random() * 1.4; g.beginPath(); const x = Math.random() * W; g.moveTo(x, Math.random() * H); g.lineTo(x + (Math.random() - 0.5) * 30, Math.random() * H); g.stroke(); }
    g.fillStyle = '#efe3c8'; g.fillRect(0, H, W, 150); g.fillStyle = '#3b2c18'; g.textAlign = 'center';
    g.font = 'italic 30px Georgia, serif'; g.fillText('Giza Zoological Garden', W / 2, H + 52);
    g.font = '24px Georgia, serif'; g.fillText('The keeper on opening day · 1 March 1891', W / 2, H + 96);
    { const pc = document.createElement('canvas'); pc.width = W; pc.height = H; pc.getContext('2d').drawImage(c, 0, 0); this.saberPhoto = pc; }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const grp = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.12, 0.05), new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.6 })); grp.add(frame);
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62 * (H + 150) / W), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 })); photo.position.z = 0.027; grp.add(photo);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.2, 10), new THREE.MeshStandardMaterial({ color: 0x1d2a24, metalness: 0.7, roughness: 0.4 })); post.position.set(0, -1.15, -0.04); grp.add(post);
    grp.position.set(GATE.x + 2.6, groundAt(GATE.x + 2.6, GATE.z - 2.5) + 1.75, GATE.z - 2.5); grp.rotation.y = Math.PI;
    return grp;
  }

  // ---------------------------------------------------------------- act control
  start(which) {
    const G = this.G, K = this.keeper, P = G.player;
    this.act = which; this.t = 0; this.stepT = 0; this.flags = {};
    for (const it of Object.values(this.items)) it.visible = false;
    for (const b of this.bottles || []) b.visible = false;
    this.hippo.root.visible = this.mother.root.visible = this.cub.root.visible = this.elephant.root.visible = false;
    if (this.portal) this.portal.visible = false;
    this.plaque.visible = false; K.waving=false;K.wt=0; K.opacity = 1; K.root.visible = true; this.setKeeperOpacity(1);
    this.closedZoo();
    if (which !== 'prologue' && G.journal && !G.journal.have) this.later2 = () => G.journal.give(true);
    // never pitch dark: the visitor carries a lit hand lantern on every night act
    if (which !== 'dawn') G.setLantern?.(true); else G.setLantern?.(false);
    if (which === 'prologue') {
      G.env.setHour(18.2, true); this.stormTo = 0; this.storm = 0; this.power = 1;
      P.setPose(GATE.x + 1.2, GATE.z - 6, 0); K.place(GATE.x - 0.6, GATE.z - 8.2, Math.PI);
      this.step = 'p'; this.later(() => welcome(this,()=>this.say('p1', () => {
        if (G.journal && !G.journal.have) { this.step = 'p-journal'; this.stepT = 0; this.offerItems(['journal']); this.say('j1'); }
        else this.seq(['p2', 'p3'], () => this.chapter('bridge'));
      })));
    } else if (which === 'bridge') {
      G.env.setHour(18.5, true); this.stormTo = 0; this.storm = 0; this.power = 1; this.setTorch(false); this.hasTorch = false;
      P.setPose(BX0 - 9, BRIDGE_Z + 0.3, -Math.PI / 2); K.place(BX0 - 7.5, BRIDGE_Z - 1.4, -Math.PI / 2 + 0.3);
      this.step = 'b-intro';
      this.later(() => this.say('b1', () => { this.step = 'b-cross'; K.goTo([[BX1 + 5.2, BRIDGE_Z + 1.4]], 'lead'); }));
    } else if (which === 'grotto') {
      G.env.setHour(21.3, true); this.stormTo = 0; this.storm = 0; this.power = 0; this.hasTorch = true; this.setTorch(true);
      P.setPose(GROTTO.door.x + 0.8, GROTTO.door.z + 5.5, 0); K.place(GROTTO.door.x - 1.0, GROTTO.door.z + 4.2, Math.PI);
      this.mother.root.visible = this.cub.root.visible = true; this.mother.root.position.set(MOTHER.x, groundAt(MOTHER.x, MOTHER.z), MOTHER.z); this.cub.root.position.set(CUB.x, groundAt(CUB.x, CUB.z), CUB.z); this.cai = null; this.animPlay(this.mother, 'Idle', 0); this.animPlay(this.cub, 'Idle', 0); this.closedZoo();
      this.step = 'g-intro'; this.later(() => this.say('g1', () => { this.step = 'g-enter'; }));
    } else if (which === 'dawn') {
      G.env.setHour(5.45, true); this.dawnT = 0; this.stormTo = 0; this.storm = 0; this.power = 0; this.setTorch(false); this.hasTorch = false;
      P.setPose(10, -92, -1.05); K.place(11, -94, 2.1);
      this.elephant.root.visible = true; this.closedZoo();
      this.step = 'd-intro'; this.later(() => this.seq(['d1', 'd2', 'd3'], () => { this.step = 'd-find'; }));
      K.goTo([[this.elephant.root.position.x - 3.8, this.elephant.root.position.z + 1.2]], 'lead');
    }
    G.ui.refresh?.();
  }
  // run once the visitor is actually in control (after the intro and the controls coach)
  later(fn) { this.pending = fn; this.pendingT = 0.9; }
  // the zoo is closed tonight: no visitors; the story's own animals stand in for their species
  closedZoo() {
    const G = this.G;
    for (const p of G.people?.list || []) p.m.visible = false;
    const own = { bridge: ['hippo', 'crocodile'], grotto: ['cheetah'], dawn: [], prologue: [] }[this.act] || [];
    for (const a of G.animals.list) { a.storyHidden = own.includes(a.id) || (this.act==='dawn' && a.id==='elephant' && a.i===0); a.holder.visible = !a.storyHidden; }
    const story = [this.mother, this.cub, this.elephant].map((a) => ({ holder: a.root, radius: a === this.elephant ? 2.2 : a === this.cub ? 0.45 : 0.8, cfg: {}, id: 'story' }));
    G.player.animalRadius = [...G.animals.list.filter((a) => !a.storyHidden), ...story.filter((a) => a.holder.visible !== false && a.holder.parent && a.holder.visible)];
    this._story = story;
  }
  say(id, cb) { return this.keeper.say(id, cb); }
  // the cheetah family is alive: she paces, sniffs and grooms her cub; she watches you come in;
  // when threatened she steps between you and the cub and swipes if you push closer; the cub plays, then hides behind her
  cheetahLife(dt) {
    const M = this.mother, C = this.cub, pp = this.G.player.pos, st = this.step, R = Math.random;
    const ai = this.cai ??= { mt: 2, ct: 1, mS: 'idle', cS: 'idle', mG: null, cG: null, swipe: 0, ref: 99 };
    const clampIn = (x, z) => ({ x: Math.min(GROTTO.x + 1.9, Math.max(GROTTO.x - 2.0, x)), z: Math.min(GROTTO.z + 2.6, Math.max(GROTTO.z - 2.3, z)) });
    const turn = (a, tx, tz, rate) => { const w = Math.atan2(tx - a.root.position.x, tz - a.root.position.z); let d = w - a.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); a.root.rotation.y += d * Math.min(1, dt * rate); return Math.abs(d); };
    const walk = (a, g, sp, clip) => { const p = a.root.position, dx = g.x - p.x, dz = g.z - p.z, d = Math.hypot(dx, dz); if (d < 0.12) return true;
      if (turn(a, g.x, g.z, 5) < 0.7) { const k = Math.min(d, sp * dt); p.x += dx / d * k; p.z += dz / d * k; p.y = groundAt(p.x, p.z); } this.animPlay(a, clip, 0.3); return false; };
    const mp = M.root.position, cp = C.root.position;
    const dP = Math.hypot(pp.x - mp.x, pp.z - mp.z);
    ai.mt -= dt; ai.ct -= dt; ai.swipe -= dt;
    // ---- mother
    if (st === 'g-threat') {
      const ux = pp.x - cp.x, uz = pp.z - cp.z, ul = Math.hypot(ux, uz) || 1, g = clampIn(cp.x + ux / ul * 1.35, cp.z + uz / ul * 1.35);
      if (!ai.inThreat) { ai.inThreat = true; ai.ref = dP; }
      if (dP > ai.ref) ai.ref = dP;
      if (ai.swipe <= 0 && dP < ai.ref - 0.6) {   // you pushed closer: a warning swipe and a snarl
        ai.ref = dP; ai.swipe = 2.6; turn(M, pp.x, pp.z, 30); this.animPlay(M, 'Attack Right Paw', 0.12, true);
        this.G.sound.callId?.('cheetah', mp, 1.2); this.heart = 1; { const Pl = this.G.player; for (const h of [Pl.hands?.left, Pl.hands?.right]) if (h) Pl.haptic(h, 0.7, 160); }
      } else if (ai.swipe < 1.2) {
        if (Math.hypot(g.x - mp.x, g.z - mp.z) > 0.25) walk(M, g, 1.3, 'Walk');
        else { turn(M, pp.x, pp.z, 6); this.animPlay(M, 'Fight Idle', 0.25); }
      }
    } else if (st === 'g-calm' || st === 'g-done') {   // back to her cub
      const g = clampIn(cp.x + 0.9, cp.z + 0.5);
      if (!walk(M, g, 0.55, 'Walk')) ai.mt = 1;
      else { turn(M, cp.x, cp.z, 2); if (ai.mt <= 0) { ai.mS = ai.mS === 'groom' ? 'idle' : 'groom'; ai.mt = ai.mS === 'groom' ? 3 : 4.5; } this.animPlay(M, ai.mS === 'groom' ? 'CheetahEatDown' : 'Idle', 0.5); }
    } else if (dP < 9.5) {   // she has noticed you: everything stops, she watches the door
      ai.ref = dP; turn(M, pp.x, pp.z, 2.5); this.animPlay(M, 'Idle', 0.5);
    } else {
      if (ai.mt <= 0) { const r = R(); ai.mS = r < 0.4 ? 'pace' : r < 0.6 ? 'sniff' : r < 0.8 ? 'groom' : 'idle'; ai.mt = ai.mS === 'idle' ? 3 + R() * 3 : ai.mS === 'pace' ? 6 : 3.2;
        ai.mG = ai.mS === 'pace' ? clampIn(MOTHER.x + (R() - 0.5) * 2.6, MOTHER.z + (R() - 0.5) * 2.2) : null; }
      if (ai.mS === 'pace') { if (walk(M, ai.mG, 0.55, 'Walk')) { ai.mS = 'idle'; ai.mt = 2 + R() * 2; } }
      else if (ai.mS === 'groom') { const g = clampIn(cp.x + 0.9, cp.z + 0.5); if (walk(M, g, 0.55, 'Walk')) { turn(M, cp.x, cp.z, 3); this.animPlay(M, 'CheetahEatDown', 0.5); } }
      else this.animPlay(M, ai.mS === 'sniff' ? 'CheetahDrinking' : 'Idle', 0.5);
    }
    // ---- cub
    if (st === 'g-threat') {   // hide behind her, away from the light
      const ux = mp.x - pp.x, uz = mp.z - pp.z, ul = Math.hypot(ux, uz) || 1, g = clampIn(mp.x + ux / ul * 1.0, mp.z + uz / ul * 1.0);
      if (walk(C, g, 1.8, 'Run')) { turn(C, pp.x, pp.z, 3); this.animPlay(C, 'Idle', 0.3); }
    } else {
      if (ai.ct <= 0) { const r = R(); ai.cS = r < 0.5 ? 'play' : r < 0.7 ? 'pounce' : 'idle'; ai.ct = ai.cS === 'play' ? 4 : ai.cS === 'pounce' ? 1.3 : 2 + R() * 2;
        const a = R() * 6.283, rr = 1.0 + R() * 0.7; ai.cG = clampIn(mp.x + Math.sin(a) * rr, mp.z + Math.cos(a) * rr); if (ai.cS === 'pounce') turn(C, mp.x, mp.z, 30); }
      if (ai.cS === 'play') { if (walk(C, ai.cG, 0.7, 'Walk')) { ai.cS = 'idle'; ai.ct = 1.5 + R() * 2; } }
      else if (ai.cS === 'pounce') this.animPlay(C, 'Jump', 0.15, true);
      else this.animPlay(C, 'Idle', 0.4);
    }
    // never inside each other
    { const dx = cp.x - mp.x, dz = cp.z - mp.z, d = Math.hypot(dx, dz) || 1; if (d < 0.85) { cp.x = mp.x + dx / d * 0.85; cp.z = mp.z + dz / d * 0.85; } }
  }
  // Research mode: a short field note with the science behind the moment
  note(title, text) { if (this.G.mode === 'research') setTimeout(() => this.G.ui.toast('Field note \u00b7 ' + title, text, ''), 2200); }
  seq(ids, done) { const go = (i) => { if (i >= ids.length) return done && done(); this.say(ids[i], () => setTimeout(() => go(i + 1), 250)); }; go(0); }
  setKeeperOpacity(o) { this.keeper.model.traverse((c) => { if (c.isMesh) { c.material.transparent = o < 1; c.material.opacity = o; c.material.depthWrite = o > 0.5; } }); }

  // chapter card with a gentle fade (no camera motion)
  chapter(next) {
    const G = this.G; this.fading = true;
    const card = document.getElementById('chapter');
    const a = ACTS[next];
    if (card) { card.querySelector('.ck').textContent = a.kicker; card.querySelector('.ct').textContent = a.title; card.classList.add('show'); }
    this.black = { t: 0, mid: () => { this.start(next); G.ui.toast(a.kicker, a.title, ''); }, hold: 3.2, done: () => { card && card.classList.remove('show'); this.fading = false; } };
    G.sound.ui('success');
  }
  complete(actName, nextAct) {
    const G = this.G; const n = ACTS[actName].n;
    try { localStorage.setItem('garden-' + (n - 1), 'yes'); } catch (e) {}
    G.journal?.unlock(n);
    G.quests.state.lit = Array.from(new Set([...(G.quests.state.lit || []), ['wetlands', 'savannah', 'canopy'][n - 1]])); G.quests.save(); G.ui.refresh();
    G.ui.toast(`${ACTS[actName].kicker} · complete`, ACTS[actName].title, nextAct ? 'The story continues…' : 'You have the key.');
    { const vd = G.player.viewDir || V(0, 0, -1), l = Math.hypot(vd.x, vd.z) || 1; G.garden?.release(G.player.pos.x + vd.x / l * 7, G.player.pos.z + vd.z / l * 7, 12, 4); }
    if (nextAct) setTimeout(() => this.openPortal(nextAct), 3500);
  }

  // a portal opens a few steps ahead; walking into it begins the next chapter
  openPortal(next) {
    const G = this.G, a = ACTS[next], pp = G.player.pos, vd = G.player.viewDir || V(0, 0, -1), l = Math.hypot(vd.x, vd.z) || 1;
    let x = pp.x + vd.x / l * 6.5, z = pp.z + vd.z / l * 6.5;
    if (this.act === 'grotto') { x = GROTTO.door.x; z = GROTTO.door.z + 6.5; }   // just outside the grotto, not among the coral
    for (let k = 0; k < 6; k++) for (const c of colliders) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), r = c.r + 1.4; if (d < r) { const n = d > 1e-3 ? 1 / d : 1; x = c.x + dx * n * r; z = c.z + dz * n * r; } }
    // Choose a reachable dry position with clearance from collision objects.
    const valid = (x,z) => walkable(x,z) && groundAt(x,z)>WATER_Y+0.05 && colliders.every(c=>Math.hypot(x-c.x,z-c.z)>c.r+1.6);
    if (!valid(x,z)) {
      let found=false;
      for (const r of [4,6,8,3,10,12]) { for(let i=0;i<24;i++){const a=Math.atan2(vd.z,vd.x)+i*Math.PI/12;const xx=pp.x+Math.cos(a)*r,zz=pp.z+Math.sin(a)*r;if(valid(xx,zz)){x=xx;z=zz;found=true;break;}} if(found)break; }
      if(!found){x=pp.x;z=pp.z;}
    }
    const g = this.portalCv.getContext('2d'); g.clearRect(0, 0, 1024, 256);
    g.fillStyle = 'rgba(20,14,8,0.62)'; g.beginPath(); g.roundRect(40, 20, 944, 216, 40); g.fill();
    g.textAlign = 'center'; g.fillStyle = '#ffcf7a'; g.font = '600 40px Inter, Arial, sans-serif'; g.fillText(a.kicker.toUpperCase(), 512, 88);
    g.fillStyle = '#fff6e6'; g.font = "italic 72px 'Cormorant Garamond', Georgia, serif"; g.fillText(a.title, 512, 166);
    g.fillStyle = 'rgba(255,240,220,0.8)'; g.font = '32px Inter, Arial, sans-serif'; g.fillText('Walk into the light to continue', 512, 214);
    this.portalTex.needsUpdate = true;
    this.portal.position.set(x, groundAt(x, z) + 1.25, z); this.portal.scale.setScalar(0.01); this.portal.visible = true; this.portalOpenT = 0;
    this.portalNext = next; this.step = 'portal';
    G.sound.ui('success'); G.ui.toast('The way is open', `${a.kicker} \u00b7 ${a.title}`, 'Follow the golden light and walk into the portal.');
    G.ui.refresh?.();
  }
  updatePortal(dt) {
    const pg = this.portal; if (!pg.visible) return;
    const P = this.G.player, cam = this.G.camera; this.portalOpenT += dt;
    pg.scale.setScalar(Math.min(1, this.portalOpenT / 1.2) ** 0.6);
    const cp = (P.xr ? this.G.renderer?.xr.getCamera() || cam : cam).getWorldPosition(V(0, 0, 0)); pg.rotation.y = Math.atan2(cp.x - pg.position.x, cp.z - pg.position.z);
    this.portalParts.sp.rotation.z += dt * 0.6; this.portalParts.disc.material.opacity = 0.75 + Math.sin(this.t * 2.2) * 0.2;
    const d = Math.min(Math.hypot(P.pos.x - pg.position.x, P.pos.z - pg.position.z), Math.hypot(cp.x - pg.position.x, cp.z - pg.position.z));
    if (d < 2.2 && this.portalOpenT > 1.2 && !this.fading) { pg.visible = false; P.controllers?.forEach((c) => P.haptic(c, 0.5, 120)); this.chapter(this.portalNext); }
  }
  setTorch(on) {
    this.torchOn = on && this.hasTorch; this.torch.intensity = 0; this.beam.visible = this.torchOn; this.torchModel.visible = this.hasTorch;
    this.G.sound.ui && this.G.sound.ui('click');
  }
  toggleTorch() { if (this.hasTorch) this.setTorch(!this.torchOn); }

  use(obj) {
    const it = obj.userData.item, G = this.G;
    if (it === 'journal') { obj.visible = false; G.journal.give(); return; }
    if (it === 'bottle' && this.step === 'b-bottles') {
      obj.visible = false; this.binned++; G.sound.ui('success'); this.sparkle(obj.position); G.player.controllers?.forEach((c) => G.player.haptic(c, 0.3, 40));
      G.ui.toast('River rescue', `${this.binned} of ${this.bottles.length} bottles cleared`, this.binned < this.bottles.length ? 'Follow the light to the next one.' : 'The bank is clean.');
      if (this.binned === 2) this.say('r3'); return;
    }
    if (it === 'torch' && this.step === 'b-torch') {
      obj.visible = false; this.hasTorch = true; this.setTorch(true); this.say('b5'); G.sound.ui('pickup'); this.step = 'b-done';
      G.player.controllers?.forEach((c) => G.player.haptic(c, 0.5, 80));
      setTimeout(() => this.complete('bridge', 'grotto'), 3800);
    } else if (it === 'key' && this.step === 'd-give') {
      obj.visible = false; G.sound.ui('pickup'); this.flags.key = true; G.player.controllers?.forEach((c) => G.player.haptic(c, 0.6, 90));
      if (this.flags.lantern) this.farewell(); else G.ui.sub('And the lantern.', 2.5);
    } else if (it === 'lantern' && this.step === 'd-give') {
      obj.visible = false; G.sound.ui('pickup'); this.flags.lantern = true; G.setLantern?.(true);
      if (this.flags.key) this.farewell(); else G.ui.sub('And the key.', 2.5);
    }
  }
  farewell() { finishWalk(this); }
  // when the story is over: lead to the nearest animal not yet recorded, until all ten are in the journal
  nextAnimal() {
    const G = this.G, rec = G.quests.state.rec, P = G.player.pos; let best = null, bd = 1e9;
    for (const a of [...G.animals.list,...this.proxies.filter(p=>p.holder.visible)]) { if (a.storyHidden || rec.includes(a.id) || !a.holder) continue; const h = a.holder.position, d = Math.hypot(h.x - P.x, h.z - P.z); if (d < bd) { bd = d; best = a; } }
    if (!best) return { text: '10/10 · J for your journal · G to review the tour or leave', goal: null };
    const h = best.holder.position, name = SPECIES[best.id]?.name || best.id;
    return { text: `Find the ${name} \u00b7 hold Q to record (${rec.length}/10)`, goal: { x: h.x, z: h.z } };
  }
  objective() {
    const s = this.step, K = this.keeper.pos;
    const kp = { x: K.x, z: K.z };
    if (!this.act) return null;
    if (s === 'portal' && this.portal.visible) { const a = ACTS[this.portalNext]; return { text: `Next: ${a.kicker.replace('VR ', '')} · ${a.title} · walk into the portal`, goal: { x: this.portal.position.x, z: this.portal.position.z } }; }
    if (s === 'p-journal') return { text: 'Take the journal with E · Open with J', goal: kp };
    if (s.startsWith('p')) return { text: 'Meet Am Saber, the night keeper', goal: kp };
    if (s === 'b-intro' || s === 'b-cross') return { text: "Experience 01 · Cross Eiffel's bridge with Am Saber", goal: { x: BMID, z: BRIDGE_Z } };
    if (s === 'b-hippo') return { text: 'Experience 01 · Stand still inside the marked ring', goal: {x: BMID, z: BRIDGE_Z} };
    if (s === 'b-go') return { text: this.flags.cut ? 'Experience 01 · The power is out. Follow Am Saber to the far bank' : 'Experience 01 · Walk on slowly to the far bank', goal: { x: BX1 + 4, z: BRIDGE_Z } };
    if (s === 'b-bottles') { const left = this.bottles.filter((b) => b.visible); let best = null, bd = 1e9; for (const b of left) { const d = Math.hypot(b.position.x - this.G.player.pos.x, b.position.z - this.G.player.pos.z); if (d < bd) { bd = d; best = b; } } return { text: `Experience 01 · Clear the plastic from the Nile bank (${this.binned}/${this.bottles.length})`, goal: best ? { x: best.position.x, z: best.position.z } : null }; }
    if (s === 'b-afterbottles' || s === 'b-go2') return { text: 'Experience 01 · Go back to Am Saber', goal: kp };
    if (s === 'b-torch') return { text: "Experience 01 · Take Am Saber's torch", goal: kp };
    if (s.startsWith('g-') && !this.flags.eyes) return { text: 'Experience 02 · Use the torch. Find the cheetah mother in the grotto', goal: { x: GROTTO.x, z: GROTTO.z } };
    if (s === 'g-threat') return { text: 'Experience 02 · Lower the torch to the ground and step back slowly', goal: this.retreatGoal };
    if (s === 'g-calm' || s === 'g-done') return { text: 'Experience 02 · She is calm now', goal: null };
    if (s === 'd-intro' || s === 'd-find') return { text: 'Experience 03 · Enter Elephant Yard and stand still near the old elephant', goal: { x: this.elephant.root.position.x, z: this.elephant.root.position.z + 5 } };
    if (s === 'd-walk') return { text: 'Experience 03 · Meet Am Saber at the 1891 gate', goal: GATE };
    if (s === 'd-give') return { text: 'Experience 03 · Take the key and the lantern', goal: kp };
    if(s==='collect')return this.G.quests.state.rec.length<10?this.nextAnimal():{text:'Return to Am Saber at the gate · G for a shortcut',goal:kp};
    if(s==='d-farewell')return {text:'A last word from Am Saber',goal:null};
    if(s==='d-end')return {text:'Enter · Open the gate to 1891',goal:null};
    return { text: '', goal: null };
  }

  // ---------------------------------------------------------------- per frame
  update(dt, cam) {
    if (!this.act) return;
    const G = this.G, P = G.player, pp = P.pos, K = this.keeper; this.t += dt; this.stepT += dt;
    if (this.black) {
      const B = this.black; B.t += dt;
      const o = B.t < 0.6 ? B.t / 0.6 : 1; P.fade.material.opacity = Math.max(P.fade.material.opacity, o);
      if (B.t >= 0.6 && B.mid) { const m = B.mid; B.mid = null; m(); }
      if (B.t >= 0.6 + B.hold) { this.black = null; B.done && B.done(); }
    }
    if (this.pending && P.enabled && !G.introOn && !this.black) { this.pendingT -= dt; if (this.pendingT <= 0) { const f = this.pending; this.pending = null; f(); if (this.later2) { const f2 = this.later2; this.later2 = null; setTimeout(f2, 6000); } } }
    // the journal is optional: if it is not taken, Saber slips it into your bag and walks on
    if (this.step === 'p-journal' && (G.journal?.have || (this.stepT > 14 && !K.voice.isPlaying))) {
      this.step = 'p'; if (!G.journal.have) { this.items.journal.visible = false; G.journal.give(); }
      this.seq(['p2', 'p3'], () => this.chapter('bridge'));
    }
    if (this.items.journal?.visible) { this.items.journal.rotation.y += dt * 0.6; }
    const kids = G.mode === 'kids';
    const moving = this.lastP ? Math.hypot(pp.x - this.lastP.x, pp.z - this.lastP.z) / Math.max(dt, 1e-3) > 0.25 : false;
    this.lastP = (this.lastP || pp.clone()).copy(pp);
    K.update(dt, pp, moving); wave(K,dt); flock(this,dt);

    // ---- storm, power, dawn
    this.storm = lerp(this.storm, this.stormTo, Math.min(1, dt * 0.25));
    G.env.storm = this.storm; G.garden.power = this.power; G.env.moonBoost = this.act === 'dawn' ? 0.6 : 1;
    if (this.act === 'dawn') { this.dawnT += dt; G.env.setHour(Math.min(6.8, 5.45 + this.dawnT * 0.028), true); }
    const camW = cam.getWorldPosition(V(0, 0, 0));
    this.dust.visible = false; const du = this.dust.material.uniforms; du.uT.value = this.t; du.uO.value = this.storm; du.uC.value.copy(camW); du.uLit.value = 0.35 + 0.65 * (1 - (G.env.night || 0));

    // ---- torch: follows the right hand (VR) or the eyes (screens); beam, light, shadow
    if (this.hasTorch) {
      const hand = P.xr ? (P.hands?.right || P.controllers?.[1]) : null;
      const o = V(0, 0, 0), q = new THREE.Quaternion();
      if (hand) { hand.getWorldPosition(o); hand.getWorldQuaternion(q); }
      else { cam.getWorldPosition(o); cam.getWorldQuaternion(q); o.add(V(0.18, -0.22, -0.25).applyQuaternion(q)); }
      this.torchModel.position.copy(o); this.torchModel.quaternion.copy(q);
      const dir = V(0, 0, -1).applyQuaternion(q);
      this.torch.position.copy(o); this.torch.target.position.copy(o).addScaledVector(dir, 6); this.torch.target.updateMatrixWorld();
      const flick = 0.96 + 0.04 * Math.sin(this.t * 31) * Math.sin(this.t * 13);
      this.torch.intensity = lerp(this.torch.intensity, this.torchOn ? 16 * flick : 0, Math.min(1, dt * 12));
      this.beam.position.copy(o); this.beam.quaternion.copy(q); this.beam.material.uniforms.uO.value = this.torchOn ? (0.45 + 0.55 * (G.env.night || 0)) * (P.xr ? 0.7 : 0.18) : 0; this.beam.material.uniforms.uT.value = this.t;
      this.torchDir = dir; this.torchPos = o;
    } else { this.torch.intensity = 0; }

    // ---- eye-shine: only when the beam actually falls on the eyes
    for (const a of [this.mother, this.cub]) {
      if (!a.root.visible || !a.eyes) continue;
      const hp = (a.head || a.inner).getWorldPosition(V(0, 0, 0));
      const fwd = V(Math.sin(a.root.rotation.y), 0, Math.cos(a.root.rotation.y)); const right = V(fwd.z, 0, -fwd.x);
      const s = a === this.cub ? 0.55 : 1;
      a.eyes[0].position.copy(hp).addScaledVector(fwd, 0.13 * s).addScaledVector(right, 0.042 * s).add(V(0, 0.045 * s, 0));
      a.eyes[1].position.copy(hp).addScaledVector(fwd, 0.13 * s).addScaledVector(right, -0.042 * s).add(V(0, 0.045 * s, 0));
      let lit = 0;
      if (this.torchOn && this.torchDir) { const v = a.eyes[0].position.clone().sub(this.torchPos); const d = v.length(); v.normalize(); const facing = v.dot(fwd) < -0.2; lit = smooth(v.dot(this.torchDir), Math.cos(0.42), Math.cos(0.12)) * (facing ? 1 : 0) * (1 - smooth(d, 10, 16)); }
      a.eyeLit = lerp(a.eyeLit || 0, lit, Math.min(1, dt * 10));
    }
    this.eyeMat.opacity = Math.min(1, Math.max(this.mother.eyeLit || 0, this.cub.eyeLit || 0) * 1.3);

    // ---- story animals
    if (this.act === 'grotto' && this.mother.root.visible) this.cheetahLife(dt);
    this.updatePortal(dt);
    for (const a of [this.mother, this.cub, this.hippo, this.elephant]) if (a.root.visible && a.mixer) a.mixer.update(dt);
    { const pp = this.G.player.pos; for (const px of this.proxies) if (px.holder.visible) px.near = Math.hypot(px.holder.position.x - pp.x, px.holder.position.z - pp.z); }
    if (this.shake) {
      const S = this.shake; S.t += dt; const k = Math.max(0, 1 - S.t / S.dur), e = k * k * S.amp;
      const br = this.bridge, b = this.bridgeBase;
      br.position.set(b.x, b.y + (Math.sin(S.t * 41) * 0.05 + Math.sin(S.t * 17.3) * 0.035) * e, b.z + Math.sin(S.t * 9.1) * 0.06 * e);
      br.rotation.set(Math.sin(S.t * 7.7) * 0.022 * e, 0, Math.sin(S.t * 13.1) * 0.006 * e);
      if (!P.xr) { const c = G.camera; c.position.set((Math.random() - 0.5) * 0.09 * e, P.eye + (Math.random() - 0.5) * 0.07 * e, 0); c.rotation.z = (Math.random() - 0.5) * 0.035 * e; }
      else if (S.t % 0.12 < dt) P.controllers?.forEach((c) => P.haptic(c, Math.min(1, 0.35 + e), 90));
      if (S.t >= S.dur) { br.position.copy(b); br.rotation.set(0, 0, 0); if (!P.xr) { G.camera.rotation.z = 0; P.applyLook?.(); } this.shake = null; }
    }
    if (this.hippoMove) {
      const M = this.hippoMove; M.t += dt; const k = smooth(M.t, 0, M.dur);
      this.hippo.root.position.y = lerp(M.from, M.to, k);
      if (M.t >= M.dur) { if (M.hideAtEnd) this.hippo.root.visible = false; this.hippoMove = null; }
    }

    // ---- splash
    if (this.spl.t >= 0) {
      const S = this.spl; S.t += dt;
      for (let i = 0; i < S.n; i++) { S.v[i * 3 + 1] -= 9.8 * dt; for (let k = 0; k < 3; k++) S.p[i * 3 + k] += S.v[i * 3 + k] * dt; if (S.p[i * 3 + 1] < WATER_Y) { S.p[i * 3 + 1] = WATER_Y; S.v[i * 3] *= 0.5; S.v[i * 3 + 2] *= 0.5; S.v[i * 3 + 1] = 0; } }
      this.splash.geometry.attributes.position.needsUpdate = true; this.splash.material.opacity = Math.max(0, 0.9 - S.t * 0.45);
      this.ring.scale.setScalar(1 + S.t * 3.5); this.ring.material.opacity = Math.max(0, 0.55 - S.t * 0.22);
      if (S.t > 3) S.t = -1;
    }

    // ---- heartbeat (grotto) with haptics
    if (this.heart > 0) {
      this.beatT = (this.beatT || 0) - dt;
      if (this.beatT <= 0) { this.beatT = 60 / (70 + 40 * this.heart); if (!kids) { G.sound.heartbeat?.(this.heart); P.controllers?.forEach((c) => P.haptic(c, 0.25 * this.heart, 40)); } }
    }

    // ---- the light column over the next goal; fades as you arrive, hidden in tense moments
    { const ob = this.objective(), g = ob && ob.goal; const d = g ? Math.hypot(g.x - pp.x, g.z - pp.z) : 0;
      const want = g && d > 5 && !this.black && !['b-hippo', 'g-threat'].includes(this.step) ? Math.min(1, (d - 5) / 6) : 0;
      this.beaconO = lerp(this.beaconO || 0, want, Math.min(1, dt * 2)); this.beacon.visible = this.beaconO > 0.02;
      if (g && this.beacon.visible) { const y = groundAt(g.x, g.z); this.beacon.position.set(g.x, y, g.z); this.beaconRing.position.set(g.x, y + 0.05, g.z); this.beaconRing.scale.setScalar(1 + (this.t % 2) * 0.6); }
      this.beacon.material.uniforms.uO.value = this.beaconO * 0.6; this.beacon.material.uniforms.uT.value = this.t; this.beaconRing.material.opacity = this.beaconO * (1 - (this.t % 2) / 2) * 0.7; }
    // Persistent ground guidance. Red outside the target, green inside.
    if (!this.floorGuide) {
      this.floorGuide = new THREE.Group(); this.scene.add(this.floorGuide);
      const mat = new THREE.MeshBasicMaterial({color:0xff6555,side:THREE.DoubleSide,depthWrite:false,toneMapped:false});
      this.floorRing = new THREE.Mesh(new THREE.RingGeometry(1.25,1.5,48),mat); this.floorRing.rotation.x=-Math.PI/2; this.floorGuide.add(this.floorRing);
      this.floorArrows=[];
      const sh=new THREE.Shape();sh.moveTo(-.35,-.35);sh.lineTo(0,.35);sh.lineTo(.35,-.35);sh.lineTo(0,-.1);sh.closePath();
      for(let i=0;i<5;i++){const a=new THREE.Mesh(new THREE.ShapeGeometry(sh),mat);a.rotation.x=-Math.PI/2;this.floorGuide.add(a);this.floorArrows.push(a);}
    }
    {const ob=this.objective(),g=ob.goal;this.floorGuide.visible=!!g&&!this.black;
      if(g){const dx=g.x-pp.x,dz=g.z-pp.z,d=Math.hypot(dx,dz),inside=d<1.5;
        this.floorRing.position.set(g.x,groundAt(g.x,g.z)+.09,g.z);this.floorRing.material.color.set(inside?0x40ff85:0xff6555);
        this.floorArrows.forEach((a,i)=>{const l=(i+1)*1.3;a.visible=d>l+1.5;if(a.visible){const x=pp.x+dx/d*l,z=pp.z+dz/d*l;a.position.set(x,groundAt(x,z)+.09,z);a.rotation.set(-Math.PI/2,0,Math.atan2(-dx,-dz));}});
        if(['b-hippo','g-threat','d-find'].includes(this.step)){const msg=inside?'Correct position — follow the task.':'Wrong position — follow the arrows to the ring.';if(this.guideMessage!==msg){this.guideMessage=msg;G.ui.sub(msg,3);}}
      }else this.guideMessage=null;
    }
    // ---- the acts
    const s = this.step;
    // act 1 — the bridge
    if (s === 'b-cross' && pp.x > BMID - 8 && !this.flags.pre) {
      this.flags.pre = true; G.sound.rumble?.(); this.bubbles = 3.2;
      G.ui.sub('(Something moves under the water.)', 2.6);
    }
    if (this.bubbles > 0) {   // bubbles rising where he will surface
      this.bubbles -= dt; const S = this.spl, x = BMID + 2.5, z = BRIDGE_Z - 9.5;
      if (S.t < 0 || S.t > 0.4) { S.t = 0.2; for (let i = 0; i < S.n; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.4; S.p.set([x + Math.cos(a) * r, WATER_Y, z + Math.sin(a) * r], i * 3); S.v.set([0, 0.4 + Math.random() * 1.2, 0], i * 3); } this.splash.material.size = 0.08; }
    } else if (this.splash) this.splash.material.size = 0.18;
    if (s === 'b-cross' && Math.abs(pp.x - BMID) < 2.2 && !this.flags.hippo) {
      this.flags.hippo = true; this.step = 'b-hippo'; this.stillT = 0; this.hippoSurge(kids);
      K.stay(true); K.look = V(this.hippo.root.position.x, 0, this.hippo.root.position.z);
      setTimeout(() => this.say('b3'), 900); this.note('Hippopotamus', 'A wide \u201cyawn\u201d is a threat display: it shows tusk-like canines that can grow to about 50 cm. Hippos are listed as Vulnerable (IUCN).');
    }
    if (s === 'b-hippo') {
      this.stillT = moving || Math.hypot(pp.x-BMID,pp.z-BRIDGE_Z)>2.2 ? 0 : this.stillT + dt;
      if ((this.stillT > 3.2) && this.stepT > 6.5 && !this.flags.calm) { this.flags.calm = true; this.say('b4', () => { this.step = 'b-go'; K.look = null; K.goTo([[BX1 + 5.2, BRIDGE_Z + 1.4]], 'lead'); }); this.hippoSink(); }
    }
    // stepping off the bridge, the lamps die: that is why the keeper hands over his torch
    if (s === 'b-go' && pp.x > BX1 - 3 && !this.flags.cut) { this.flags.cut = true; this.powerCut(); setTimeout(() => this.say('b2'), 1300); }
    if (s === 'b-go' && this.flags.cut && pp.x > BX1 + 2.5 && !K.voice.isPlaying && !this.flags.b6) {
      this.flags.b6 = true; this.step = 'b-bottles'; this.binned = 0;
      for (const b of this.bottles) b.visible = true;
      this.say('b6'); this.note('Plastic', 'Plastic in rivers breaks down into microplastics that enter the food chain. Hippos graze on river banks at night and can swallow litter with the grass.');
    }
    // tension while you work in the dark: the hippo grunts somewhere in the water
    if (s === 'b-bottles' && (this.gruntT = (this.gruntT ?? 6) - dt) < 0) { this.gruntT = 9 + Math.random() * 7; if (G.mode !== 'kids') G.sound.callId?.('hippo', V(BMID + 6, WATER_Y, BRIDGE_Z - 12), 0.35); }
    if (s === 'b-bottles' && this.binned >= this.bottles.length && !K.voice.isPlaying) {
      remember({clean:true});this.step = 'b-afterbottles'; this.say('b7', () => { this.step = 'b-go2'; });
      // the river says thank you: lanterns rise over the clean water, and Bahr surfaces calmly far off, then sinks again
      G.garden?.release(BMID + 4, BRIDGE_Z - 10, 14, 6); G.sound.ui('success');
      const h = this.hippo; h.root.visible = true; h.root.position.set(BMID + 7, WATER_Y - 2.4, BRIDGE_Z - 14); h.root.rotation.y = Math.atan2(pp.x - h.root.position.x, pp.z - h.root.position.z) + Math.PI; this.animPlay(h, 'Idle', 0);
      this.hippoMove = { t: 0, from: WATER_Y - 2.4, to: WATER_Y - 0.75, dur: 2.5 };
      setTimeout(() => { this.hippoMove = { t: -2.5, from: WATER_Y - 0.75, to: WATER_Y - 2.6, dur: 3, hideAtEnd: true }; }, 6500);
      G.ui.toast('River rescue', 'The bank is clean', 'Bahr surfaces, calm this time. Look over the water.');
    }
    if (s === 'b-go2' && K.arrived() && !K.voice.isPlaying) {
      this.step = 'b-torch'; K.stay(true);
      this.offerItems(['torch']);
    }
    for (const b of this.bottles) if (b.visible) { b.position.y += Math.sin(this.t * 2 + b.userData.bottle) * 0.0008; const pn = b.userData.pin; if (pn) pn.material.opacity = 0.65 + 0.35 * Math.sin(this.t * 3 + b.userData.bottle); }
    if (this.spark) { const S = this.spark; S.t += dt; const a = S.pts.geometry.attributes.position; for (let i = 0; i < a.count; i++) { S.v[i * 3 + 1] -= 2.5 * dt; a.setXYZ(i, a.getX(i) + S.v[i * 3] * dt, a.getY(i) + S.v[i * 3 + 1] * dt, a.getZ(i) + S.v[i * 3 + 2] * dt); } a.needsUpdate = true; S.pts.material.opacity = Math.max(0, 1 - S.t / 1.2); if (S.t > 1.2) { this.scene.remove(S.pts); S.pts.geometry.dispose(); this.spark = null; } }
    if (this.items.torch.visible) { this.items.torch.rotation.y += dt; this.items.torch.position.y += Math.sin(this.t * 2) * 0.0015; }

    // act 2 — the grotto
    if (this.act === 'grotto') {
      const dIn = Math.hypot(pp.x - GROTTO.x, pp.z - GROTTO.z);
      if (s === 'g-enter' && dIn < 10 && !this.flags.g0) { this.flags.g0 = true; G.sound.callId?.('cheetah', V(MOTHER.x, 0.5, MOTHER.z), 0.4); }
      if (s === 'g-enter' && dIn < 6.2 && !this.flags.g2) { this.flags.g2 = true; this.say('g2'); this.heart = 0.35; }
      if (s === 'g-enter' && (this.mother.eyeLit || 0) > 0.55 && !this.flags.eyes) {
        this.flags.eyes = true; this.step = 'g-threat'; this.threatD = Math.hypot(pp.x - MOTHER.x, pp.z - MOTHER.z); const safeD=Math.max(this.threatD,0.1); this.retreatGoal={x:pp.x+(pp.x-MOTHER.x)/safeD*2.4,z:pp.z+(pp.z-MOTHER.z)/safeD*2.4}; this.stepT = 0;
        this.say('g3', () => this.say('g4')); this.heart = 1; this.note('Cheetah', 'Eye-shine comes from the tapetum lucidum, a mirror layer behind the retina that helps cats see in low light. Cheetahs are listed as Vulnerable (IUCN).');
        this.animPlay(this.mother, 'Fight Idle', 0.25); if (!kids) G.sound.callId?.('cheetah', this.mother.root.position, 1.25);
        K.stay(false); K.look = V(MOTHER.x, 0.6, MOTHER.z);
      }
      if (s === 'g-threat') {
        const d = Math.hypot(pp.x - MOTHER.x, pp.z - MOTHER.z);
        const low = !this.torchOn || (this.torchDir && this.torchDir.y < -0.45);
        if (!this.flags.growl2 && this.stepT > 5 && !low && !kids) { this.flags.growl2 = true; G.sound.callId?.('cheetah', this.mother.root.position, 1.0); }
        if (low && d > this.threatD + 1.1 && this.retreatGoal && Math.hypot(pp.x-this.retreatGoal.x,pp.z-this.retreatGoal.z)<1.4 && this.stepT > 4) { this.step = 'g-calm'; this.heart = 0.3; this.animPlay(this.mother, 'Idle', 0.8); this.stepT = 0; this.say('g5', () => { this.heart = 0; this.step = 'g-done'; this.say('g6', () => this.complete('grotto', 'dawn')); }); K.look = null; }
      }
    }

    // act 3 — dawn
    if (this.act === 'dawn') {
      G.sound.dawnBirds?.(smooth(this.dawnT, 5, 40));
      const ep = this.elephant.root.position, dE = Math.hypot(pp.x - ep.x, pp.z - ep.z);
      if (s === 'd-find' && dE < 6.5 && Math.hypot(pp.x-ep.x,pp.z-ep.z-5)<1.5 && !moving && !this.flags.ele) {
        this.flags.ele = true; G.sound.callId?.('elephant', this.elephant.root.position, 1.0);
        this.note('African elephant', 'Elephants talk in rumbles partly below human hearing (infrasound), felt through the ground kilometres away. African savanna elephants are Endangered (IUCN).');
        this.say('d4', () => { this.step = 'd-walk'; this.chapterSoft(() => { G.player.setPose(GATE.x + 1.2, GATE.z - 14, Math.PI); this.keeper.place(GATE.x - 0.6, GATE.z - 3.6, 0); this.keeper.stay(true); this.flags.walkStart = true; }); });
      }
      if (s === 'd-walk' && this.flags.walkStart && pp.z > GATE.z - 8 && !this.flags.d5) {
        this.flags.d5 = true;
        { K.stay(true); this.say('d5', () => this.say('d6', () => { this.step = 'd-give'; this.offerItems(['key', 'lantern']); })); };
      }
      for (const k of ['key', 'lantern']) if (this.items[k].visible) this.items[k].rotation.y += dt * 0.8;
      if(s==='collect' && G.quests.state.rec.length>=10 && Math.hypot(pp.x-K.pos.x,pp.z-K.pos.z)<4 && P.enabled && !G.journal.isOpen)this.farewell();

    }
  }

  chapterSoft(mid) { this.black = { t: 0, mid, hold: 1.4 }; }

  powerCut() {
    const G = this.G; let n = 0; this.G.sound.powerCut?.();
    const flick = () => { n++; this.power = n % 2 ? 0.15 : 1; if (n < 6) setTimeout(flick, 90 + Math.random() * 160); else { this.power = 0; G.env.setHour(20.2); } };
    flick();
  }
  hippoSurge(kids) {
    const G = this.G, h = this.hippo; h.root.visible = true;
    const x = BMID + 2.5, z = BRIDGE_Z - 9.5;   // far enough to be seen over the railing h.root.position.set(x, WATER_Y - 2.4, z); h.root.rotation.y = Math.atan2(BMID - x, BRIDGE_Z - z) + Math.PI;   // face the bridge (model faces backwards)
    this.animPlay(h, 'Idle', 0);
    this.shake = { t: 0, dur: kids ? 1.2 : 2.6, amp: kids ? 0.25 : 1 };
    G.sound.bridgeShake?.(kids ? 0.4 : 1);
    this.hippoMove = { t: 0, from: WATER_Y - 2.4, to: WATER_Y - 0.62, /* back, head and eyes above water; legs stay hidden */ dur: kids ? 1.6 : 0.55 };
    setTimeout(() => { this.animPlay(h, 'Yawn', 0.3); if (!kids) G.sound.callId?.('hippo', h.root.position, 1.3); G.player.controllers?.forEach((c) => G.player.haptic(c, kids ? 0.3 : 1, 260)); }, kids ? 1200 : 500);
    // splash
    const S = this.spl; S.t = 0;
    for (let i = 0; i < S.n; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.2; S.p.set([x + Math.cos(a) * r, WATER_Y, z + Math.sin(a) * r], i * 3); const sp = (kids ? 2 : 4) + Math.random() * 3; S.v.set([Math.cos(a) * sp * 0.4, sp * (0.6 + Math.random() * 0.6), Math.sin(a) * sp * 0.4], i * 3); }
    this.ring.position.set(x, WATER_Y + 0.03, z);
    G.sound.splash?.(kids ? 0.5 : 1);
  }
  hippoSink() {
    const h = this.hippo; this.animPlay(h, 'Idle', 0.6);
    // he holds his ground a moment, then slides back under (on the game clock)
    this.hippoMove = { t: -1.5, from: h.root.position.y, to: WATER_Y - 2.6, dur: 4.5, hideAtEnd: true };
  }
}
