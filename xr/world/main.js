import {tree,memory} from './goodbye.js';
// Giza Zoo · The Keeper's Key — boot, routing, HUD, interaction and the frame loop.
import { Story } from './story.js';
import { Journal } from './journal.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { buildTerrain, buildWater, heightAt, riverX, WATER_Y, PLAZA, KOPJE, LAKE } from './terrain.js';
import { Environment } from './env.js?v=quest-stable-3';
import { buildFlora, windUniform, playerUniform, colliders, cullFlora } from './flora.js';
import { Garden } from './garden.js?v=quest-stable-3';
import { AnimalCard, makeMRCard } from './animalcard.js';
import { buildProps, lanterns } from './props.js';
import { Animals } from './animals.js?v=quest-stable-3';
import { Sound } from './audio.js';
import { Player, groundAt } from './player.js?v=quest-direction-4';
import { Quests, placeName } from './quests.js';
import { XRUI } from './xrui.js';
import { Guide } from './guide.js';
import { People } from './people.js';
import { Lake } from './lake.js';
import { drawMap } from './ui3d.js';
import { SPECIES, ROUTES, INFO_POINTS } from './data.js';

THREE.Cache.enabled = true;
if(window.gzAudio?.ctx) THREE.AudioContext.setContext(window.gzAudio.ctx);
const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const params = new URLSearchParams(location.search);
const isQuest = /OculusBrowser|Quest/i.test(navigator.userAgent);

const G = {
  mode: params.get('mode') || store.get('gz-mode', 'visitor'),
  quality: isQuest ? 'low' : store.get('gz-quality', 'high'),
  start: params.get('start') || params.get('route') || 'gate',
  xrSupported: null,
  lanterns,
};

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: !isQuest, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, G.quality === 'low' ? 1 : 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = !isQuest; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
renderer.xr.setFramebufferScaleFactor(isQuest ? 0.70 : 0.75);
$('scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 2600);

// cinematic post-processing on screens (bloom, filmic grade, vignette, grain). The headset renders directly.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// sanitise HDR before bloom: no NaN / Inf from sky or additive glows
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 s = c.rgb; if (any(isnan(s)) || any(isinf(s)) || s.r > 6.0e4 || s.g > 6.0e4 || s.b > 6.0e4) s = vec3(0.75, 0.8, 0.85); gl_FragColor = vec4(clamp(s, 0.0, 12.0), 1.0); }',
}));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.55, 0.86);
composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uWarm: { value: 0.5 }, uAspect: { value: innerWidth / innerHeight } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uWarm, uAspect; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      // gentle S-curve and warm afternoon split-tone
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 cc = clamp(col, 0.0, 1.0);
      col = mix(col, cc * cc * (3.0 - 2.0 * cc) + max(col - 1.0, 0.0), 0.22);
      col += vec3(0.035, 0.018, -0.02) * uWarm * smoothstep(0.35, 1.0, l);
      col += vec3(-0.012, 0.0, 0.018) * (1.0 - smoothstep(0.0, 0.35, l));
      col = max(mix(vec3(l), col, 1.08), 0.0);
      // vignette
      vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
      col *= 1.0 - 0.38 * smoothstep(0.35, 1.05, length(d));
      // film grain
      col += (h(vUv * 1024.0 + uTime) - 0.5) * 0.018;
      gl_FragColor = vec4(max(col, 0.0), c.a);
    }`,
});
composer.addPass(grade);
composer.addPass(new OutputPass());
const usePost = () => G.quality !== 'low' && !G.lite && !renderer.xr.isPresenting;
G.scene = scene; G.renderer = renderer; G.camera = camera; window.GZ = G;
G.step = (n = 1) => { for (let i = 0; i < n; i++) tick(); };

// ------------------------------------------------------------------ loading
const loadMsgs = ['Opening the gate', 'Planting the acacias', 'Filling the Nile', 'Raking the paths', 'Waking the animals', 'Trimming the lanterns', 'Setting the sun'];
let loadMsgI = 0; const loadTimer = setInterval(() => { loadMsgI = (loadMsgI + 1) % loadMsgs.length; $('loadMsg').textContent = loadMsgs[loadMsgI]; }, 1600);
const manager = new THREE.LoadingManager();
manager.onProgress = (url, done, total) => setLoad(done / total);
function setLoad(p) { $('loadBar').style.width = Math.round(p * 100) + '%'; $('loadPct').textContent = Math.round(p * 100) + '%'; const f = $('lampFill'); f.setAttribute('height', 60 * p); f.setAttribute('y', 112 - 60 * p); $('lampGlow').style.opacity = 0.2 + 0.8 * p; }
const draco = new DRACOLoader(manager); draco.setDecoderPath('xr/lib/addons/libs/draco/gltf/');
const gltfLoader = new GLTFLoader(manager); gltfLoader.setDRACOLoader(draco);
const texLoader = new THREE.TextureLoader(manager);
function tex(url, srgb = true, rep = true) { const t = texLoader.load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = isQuest ? 2 : 8; return t; }

const PROP_FILES = ['acacia_1', 'acacia_2', 'acacia_3', 'banyan_a', 'banyan_b', 'ficus_a', 'palm_1', 'palm_2', 'bush_a', 'bush_b', 'rock1', 'rock2', 'rock3', 'stone', 'grass', 'papyrus', 'lotus', 'lantern', 'bench', 'fence', 'kiosk', 'boardwalk', 'signpost', 'basket', 'bottle', 'egret', 'gate', 'swan', 'arch', 'curb', 'flower_white', 'flower_blue', 'flower_yellow', 'tall_a', 'tall_b', 'tall_c', 'pavilion', 'rail', 'stone_moss'];

async function boot() {
  const T = { grass: tex('xr/world/assets/tex/grass.jpg'), dirt: tex('xr/world/assets/tex/dirt_color.jpg'), dirtN: tex('xr/world/assets/tex/dirt_normal.jpg', false), waterN: tex('xr/world/assets/tex/waternormals.jpg', false), forest: tex('xr/world/assets/tex/forest_ground.jpg'), forestR: tex('xr/world/assets/tex/forest_rough.jpg', false) };
  const A = {};
  // the low setting (Meta Quest) uses lighter copies of the heaviest trees, made with meshoptimizer
  const LO = new Set(['banyan_a', 'banyan_b', 'bush_a', 'tall_a', 'tall_b', 'tall_c', 'ficus_a']);
  await Promise.all(PROP_FILES.map(async (n) => { const g = await gltfLoader.loadAsync(`xr/world/assets/models/${G.quality === 'low' && LO.has(n) ? 'lo/' : ''}${n}.glb`); A[n] = g.scene; }));
  G.assets = A;
  // sandstone for the arch and curbs (no texture tint, like the real limestone)
  for (const [n, col] of [['arch', 0xa8916a], ['curb', 0x9d927c]]) A[n].traverse((o) => { if (o.isMesh && !/Iron/.test(o.material.name)) { o.material = o.material.clone(); o.material.map = null; o.material.color.set(col); o.material.roughness = 0.92; } });

  G.env = new Environment(renderer, scene);
  G.env.xrLite = isQuest;
  G.env.setHour(14.2, true);
  scene.add(buildTerrain(T));
  G.water = buildWater(T); scene.add(G.water);
  scene.add(buildFlora(A, G.quality));
  G.propsRoot = buildProps(A); scene.add(G.propsRoot);

  G.animals = new Animals(scene);
  await G.animals.load(gltfLoader);
  G.sound = new Sound(camera);
  await G.sound.load(scene, G.animals);

  G.people = new People(scene);
  const [vis, visAnim] = await Promise.all([gltfLoader.loadAsync('xr/world/assets/models/visitor.glb'), gltfLoader.loadAsync('xr/world/assets/models/visitor_anims.glb')]);
  G.people.build(vis, visAnim);
  G.lake = new Lake(scene, A);
  G.garden = new Garden(G, scene);
  if (G.quality !== 'low') G.garden.buildMirror(renderer);
  { const r0 = G.lake.ripple.bind(G.lake); G.lake.ripple = (x, z, d = 0) => { r0(x, z, d); G.garden.ripple(x, z, d); }; }
  G.player = new Player(renderer, scene, camera, gltfLoader);
  G.player.animalRadius = [...G.animals.list, ...G.people.list.map((p) => ({ holder: p.m, radius: 0.6, cfg: {}, id: 'person' }))];
  G.quests = new Quests(G); G.quests.build();
  for (const p of G.people.list) G.quests.interactables.push(p.m);
  for (const s of G.lake.swans) G.quests.interactables.push(s);
  // The Keeper's Key — the story layer (three acts = the three VR experiences)
  G.journal = new Journal(G, scene); await G.journal.load(); G.journal.build();
  G.story = new Story(G, scene);
  await G.story.load(gltfLoader);
  G.story.build();
  G.quests.storyMode();
  G.xrui = new XRUI(G); G.xrui.attach(scene, camera);
  G.card = new AnimalCard(G, scene);
  G.guide = new Guide(G.animals.gltfs, G.quests, () => G.mode);
  buildHandLantern();
  buildMR();
  tree(G);initUI();
  // warm up: compile shaders once so the first frame in the garden doesn't stall
  G.env.update(0.016, new THREE.Vector3(0, 0, 40), 0);
  await renderer.compileAsync(scene, camera);
  clearInterval(loadTimer);
  setLoad(1);
  setTimeout(() => { $('load').style.opacity = 0; setTimeout(() => $('load').hidden = true, 800); }, 250);
  renderer.setAnimationLoop(tick);
  route();
  // came from the site's VR button: on a headset, go straight to the safety screen and its one Enter VR tap
  // (browsers only allow a VR session to start from a tap on this page)
  if (params.get('vr') === '1') setTimeout(openVR, 1100);
}

boot().catch((e) => {
  console.error(e); clearInterval(loadTimer);
  $('loadMsg').hidden = true; $('loadErr').hidden = false; $('loadErrMsg').textContent = 'The garden could not open. ' + (e?.message || e);
});
$('retry').onclick = () => location.reload();

// ------------------------------------------------------------------ hand lantern
function buildHandLantern() {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d241f, metalness: 0.6, roughness: 0.45 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb8894a, metalness: 1, roughness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffa53a, emissiveIntensity: 0, roughness: 0.1, transparent: true, opacity: 0.85 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.03, 16), iron); base.position.y = 0.015;
  const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 16, 1, true), glass); gl.position.y = 0.09;
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd08a })); flame.position.y = 0.085; flame.scale.y = 1.6;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.05, 16), iron); cap.position.y = 0.175;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.005, 6, 20), brass); ring.position.y = 0.22;
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.13, 0.006), iron); const a = i * Math.PI / 2; b.position.set(Math.cos(a) * 0.05, 0.09, Math.sin(a) * 0.05); g.add(b); }
  g.add(base, gl, flame, cap, ring);
  const light = new THREE.PointLight(0xffb060, 0, 14, 1.8); light.position.y = 0.1; g.add(light);
  g.userData = { glass, flame, light };
  g.traverse((c) => { if (c.isMesh) c.castShadow = false; });
  G.hand = g;
  camera.add(g); g.position.set(0.34, -0.4, -0.7); g.scale.setScalar(0.8);
  setLantern(false);
}
function setLantern(on) {
  G.player.lanternOn = on; const u = G.hand.userData;
  u.glass.emissiveIntensity = on ? 1.05 : 0; u.flame.visible = on; u.light.intensity = 0;
  $('aLight').classList.toggle('on', on);
}
G.toggleLantern = () => { setLantern(!G.player.lanternOn); G.sound.ui('click'); };
G.setLantern = setLantern;

// ------------------------------------------------------------------ mixed reality window
function buildMR() {
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0x665544, 1.6));
  const d = new THREE.DirectionalLight(0xfff2dc, 2.2); d.position.set(2, 5, 3); d.castShadow = true; s.add(d);
  // the animal stands on your real floor: only its soft shadow is drawn there
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.2, 64), new THREE.ShadowMaterial({ opacity: 0.38 }));
  disc.rotation.x = -Math.PI / 2; disc.receiveShadow = true;
  d.shadow.mapSize.set(1024, 1024); Object.assign(d.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 20 });
  const rim = new THREE.Mesh(new THREE.RingGeometry(1.88, 1.93, 96), new THREE.MeshBasicMaterial({ color: 0xb8ffcf, side: THREE.DoubleSide, transparent: true, opacity: 0.35 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.005;
  const portal = new THREE.Group(); portal.add(disc, rim); portal.position.set(0, 0.01, -2.6); s.add(portal);
  const card = makeMRCard(); card.position.set(-1.2, 1.3, -1.55); card.lookAt(0, 1.3, 0); s.add(card);
  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.27, 48), new THREE.MeshBasicMaterial({ color: 0xb8ffcf, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  reticle.rotation.x = -Math.PI / 2; reticle.visible = false; reticle.renderOrder = 5; s.add(reticle);
  G.mr = { scene: s, portal, animal: null, mixer: null, on: false, light: d, card, reticle, small: false };
  const pick = $('arPick'); pick.innerHTML = Object.entries(SPECIES).map(([id, sp]) => `<option value="${id}">${sp.name}</option>`).join('');
}
function mrShow(id) {
  const M = G.mr; if (M.animal) M.portal.remove(M.animal);
  const gl = G.animals.gltfs[id]; const cfg = G.animals.list.find((a) => a.id === id);
  const m = SkeletonUtils.clone(gl.scene); m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  M.mixer = null;
  if (gl.animations.length) { M.mixer = new THREE.AnimationMixer(m); const c = gl.animations.find((a) => a.name === (cfg.cfg.clips.idle || cfg.cfg.clips.eat || cfg.cfg.clips.walk)) || gl.animations[0]; M.mixer.clipAction(c).play(); M.mixer.update(0.01); }
  m.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(m, true); const sz = box.getSize(new THREE.Vector3());
  const full = cfg.inner.scale.x;  // same real-world scale as in the garden
  m.scale.setScalar(full); m.position.set(-(box.min.x + box.max.x) / 2 * full, -box.min.y * full, -(box.min.z + box.max.z) / 2 * full);
  const holder = new THREE.Group(); holder.add(m); holder.rotation.y = 0.6; M.portal.add(holder); M.animal = holder; M.id = id;
  M.card.userData.draw(id); if (M.on) G.sound.say(id);
}

// mixed reality controls: aim at the real floor (local-floor: y = 0), trigger places, grip = next animal,
// right stick ← → turns the animal, ↑ ↓ switches real size / tabletop size. Walk around it in your room.
const _mo = new THREE.Vector3(), _md = new THREE.Vector3(), _mh = new THREE.Vector3(), _mt = new THREE.Vector3();
function mrAim() {
  const c = G.player.hands.right || G.player.hands.left; if (!c) return null;
  c.updateMatrixWorld(); _mo.setFromMatrixPosition(c.matrixWorld); _md.set(0, 0, -1).transformDirection(c.matrixWorld);
  if (_md.y > -0.05) return null; const t = -_mo.y / _md.y; if (t > 9) return null;
  return _mo.clone().addScaledVector(_md, t);
}
function mrFrame(dt) {
  const M = G.mr; if (M.mixer) M.mixer.update(dt);
  const hit = mrAim(); M.reticle.visible = !!hit; if (hit) { M.reticle.position.copy(hit); M.reticle.position.y = 0.01; }
  M.aim = hit;
  const R = G.player.hands.right; const [sx, sy] = G.player.axes(R);
  if (M.animal) { M.animal.rotation.y += sx * dt * 1.6; }
  if (Math.abs(sy) > 0.7 && !M.stickHeld) { M.stickHeld = true; M.small = sy > 0; M.portal.scale.setScalar(M.small ? 0.25 : 1); G.sound.ui('click'); }
  if (Math.abs(sy) < 0.3) M.stickHeld = false;
  // the card stays within reach, beside the line to the animal, turned to face you
  camera.getWorldPosition(_mh); M.portal.getWorldPosition(_mt);
  _md.set(_mt.x - _mh.x, 0, _mt.z - _mh.z); if (_md.lengthSq() < 1e-4) _md.set(0, 0, -1); _md.normalize();
  _mt.copy(_mh).addScaledVector(_md, 0.95); _mt.x += -_md.z * 0.45; _mt.z += _md.x * 0.45; _mt.y = _mh.y - 0.1;
  if (_mt.distanceTo(M.card.position) > 0.6 || !M.cardSet) { M.card.position.lerp(_mt, M.cardSet ? Math.min(1, dt * 3) : 1); M.cardSet = true; }
  M.card.lookAt(_mh.x, M.card.position.y, _mh.z);
}
function mrPlace() {
  const M = G.mr; if (!M.aim) return false;
  M.portal.position.set(M.aim.x, 0.005, M.aim.z);
  camera.getWorldPosition(_mh); M.portal.rotation.y = Math.atan2(_mh.x - M.aim.x, _mh.z - M.aim.z);
  G.sound.ui('pickup'); G.sound.say(M.id); return true;
}
function mrNext() { const ids = Object.keys(SPECIES); mrShow(ids[(ids.indexOf(G.mr.id) + 1) % ids.length]); }

// ------------------------------------------------------------------ UI
const ui = {
  toast(k, t, p) {
    $('toastK').textContent = k; $('toastT').textContent = t; $('toastP').textContent = p;
    const el = $('toast'); el.classList.add('show'); clearTimeout(ui._tt); ui._tt = setTimeout(() => el.classList.remove('show'), 5200);
    if (G.player?.xr) G.xrui.toast(k, t, p);
  },
  sub(text, secs = 3) {
    const el = $('sub'); el.textContent = text; el.style.opacity = 1; clearTimeout(ui._st); ui._st = setTimeout(() => el.style.opacity = 0, secs * 1000);
    if (G.player?.xr) G.xrui.sub(text, secs);
  },
  info(pt) {
    const el = $('info');
    if (pt) {
      $('infoK').textContent = pt.route ? ROUTES[pt.route].short + ' · info circle' : 'Info circle'; $('infoT').textContent = pt.title; $('infoP').textContent = G.mode === 'research' ? pt.research : pt.visitor;
      $('infoAct').innerHTML = pt.feed ? '<button class="btn primary" id="feedBtn" style="height:38px">Feed the fish · E</button>' : '';
      if (pt.feed) $('feedBtn').onclick = feedFish;
      el.classList.add('show');
    } else el.classList.remove('show');
    if (G.player?.xr) G.xrui.info(pt);
  },
  refresh() {
    const q = G.quests; if (!q) return;
    $('recCount').textContent = q.state.rec.length;
    [...$('lanDash').children].forEach((el, i) => el.classList.toggle('on', i < q.state.lit.length));
    document.querySelectorAll('[data-ln]').forEach((el) => el.classList.toggle('on', q.state.lit.includes(el.dataset.ln)));
    $('bagBar').style.width = (q.bag / 6 * 100) + '%';
  },
};
G.ui = ui;

function buildCompass(el) {
  const tape = el.querySelector('.tape'); const px = 4; let h = '';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -360; d <= 720; d += 15) { const n = ((d % 360) + 360) % 360; h += `<span class="t ${names[n] ? 'c' : ''}" style="left:${d * px}px">${names[n] || n}</span>`; }
  tape.innerHTML = h; el.userData = { px, markers: [] };
}
function setCompass(el, bearing, markers = []) {
  const px = el.userData.px; el.querySelector('.tape').style.transform = `translateX(${-bearing * px}px)`;
  while (el.userData.markers.length < markers.length) { const m = document.createElement('div'); m.className = 'm'; el.appendChild(m); el.userData.markers.push(m); }
  el.userData.markers.forEach((m, i) => {
    const mk = markers[i]; if (!mk) { m.hidden = true; return; }
    let d = mk.bearing - bearing; d = ((d + 540) % 360) - 180;
    m.hidden = Math.abs(d) > 70; m.style.left = `calc(50% + ${d * px}px)`; m.className = 'm' + (mk.lit ? ' lit' : '');
    m.innerHTML = `<b>${mk.icon}</b>${mk.dist}m`;
  });
}
const bearingOf = (dx, dz) => ((Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360;
const coord = (x, z) => `E ${(3120 + x).toFixed(1).padStart(6, '0')} · N ${(890 - z).toFixed(1).padStart(6, '0')}`;

const PLACES = [['The 1891 Gate', 0, 54, 0], ['Kiosk Plaza', 0, 20, 0], ['Savannah Plain', -40, -2, Math.PI / 2], ['The Kopje', KOPJE.x + 9, KOPJE.z + 8, 0.9], ['Cheetah Rise', -30, 30, Math.PI / 2], ['The Fish Lake', LAKE.x - 15.5, LAKE.z + 3, -Math.PI / 2 - 0.2], ['Papyrus Bank', riverX(8) - 19, 8, -Math.PI / 2], ['The Nile Bridge', riverX(-12) - 16, -12, -Math.PI / 2], ['Flamingo Shallows', riverX(-40) - 18, -40, -Math.PI / 2], ['Carriage Road', 0, -14, 0], ['The Old Banyan', -3, -44, 0.6], ['Elephant Yard', 10, -92, -1.05], ['Rhino Paddock', -12, -84, 0.8]];
G.places = PLACES;
G.travel = (i) => {
  const [n, x, z, yaw] = PLACES[i];
  if (!G.spawned) G.spawned = true;
  G.player.setPose(x, z, yaw); G.player.fade.material.opacity = 1;
  closeDrawer(); if (!G.player.xr && location.hash !== '#/explore') location.hash = '#/explore';
  ui.sub(n, 2.5); G.sound.ui('click');
};

function openDrawer() { $('drawer').classList.add('open'); $('menuBtn').setAttribute('aria-expanded', 'true'); if (document.pointerLockElement) document.exitPointerLock(); }
function closeDrawer() { $('drawer').classList.remove('open'); $('menuBtn').setAttribute('aria-expanded', 'false'); }
function openPause(tab = 'settings') {
  $('pause').hidden = false; G.paused = true; G.player.enabled = false;
  $('pauseK').textContent = location.hash === '#/explore' ? 'Paused' : 'Giza Zoo';
  $('pauseTabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === tab));
  $('tab-settings').hidden = tab !== 'settings'; $('tab-help').hidden = tab !== 'help';
  if (document.pointerLockElement) document.exitPointerLock();
}
function closePause() { $('pause').hidden = true; G.paused = false; if (location.hash === '#/explore') G.player.enabled = true; }
function feedFish() {
  const P = G.player, d = P.viewDir;
  G.lake.feed(P.pos, new THREE.Vector3(d.x, 0, d.z).normalize());
  G.sound.ui('pickup'); ui.sub('The water stirs — tilapia and koi rise to the surface.', 3);
  if (P.xr) P.haptic(P.hands.right, 0.4, 60);
}

function initUI() {
  buildCompass($('hudCompass'));
  ui.refresh();
  // UI sound feedback on every control (doctor: audio feedback, hover + click effects)
  document.addEventListener('pointerover', (e) => { const b = e.target.closest('.btn,.ib,.da,.route,.toggle button,#drawer nav a,#drawer nav button,.list button,.places button'); if (b && b !== ui._lastHover) { ui._lastHover = b; G.sound.ui('hover'); } });
  document.addEventListener('click', (e) => { if (e.target.closest('.btn,.ib,.da,.route,.toggle button,#drawer a,#drawer button,.list button,.places button,.tabs button')) G.sound.ui('click'); });
  G.setSound = (on, resumeAudio = true) => {
    window.gzAudio?.set(on); G.sound.setEnabled(on, resumeAudio); const b = $('soundBtn'); b.setAttribute('aria-pressed', on); b.dataset.tip = on ? 'Sound on' : 'Sound off';
    b.setAttribute('aria-label', on ? 'Sound is on. Turn sound off' : 'Sound is off. Turn sound on');
    b.innerHTML = `<svg class="ico"><use href="#i-${on ? 'sound' : 'mute'}"/></svg>`; $('sSound').textContent = on ? 'On' : 'Off';
  };
  G.setSound(window.gzAudio?.enabled ?? false, false);
  const journalAction=()=>{
    if(G.journal.have)G.journal.toggle();
    else ui.toast('The Keeper’s Journal','Meet Am Saber','After his welcome, take the book with E or wait for him to put it in your bag.');
  };
  $('aJournal').onclick=journalAction;
  $('jPrev').onclick=()=>G.journal.turn(-1);
  $('jNext').onclick=()=>G.journal.turn(1);
  $('jClose').onclick=()=>G.journal.toggle(false);
  $('backGate').onclick=()=>{G.waypoint=null;G.player.setPose(-.6,51.6,Math.PI);location.hash='#/explore'};
  $('continueRound').onclick=()=>{ location.hash='#/explore'; };
  $('soundBtn').onclick = () => G.setSound(!G.sound.enabled);
  $('sSound').onclick = () => G.setSound(!G.sound.enabled);
  $('sMusic').textContent = 'On'; $('sMusic').onclick = () => { G.sound.setMusic(!G.sound.musicOn); $('sMusic').textContent = G.sound.musicOn ? 'On' : 'Off'; if (G.sound.musicOn && !G.sound.enabled) G.setSound(true); };
  $('sNarr').onclick = () => { G.sound.narrateOn = !G.sound.narrateOn; $('sNarr').textContent = G.sound.narrateOn ? 'On' : 'Off'; if (!G.sound.narrateOn) window.speechSynthesis?.cancel(); };
  G.setMode = (m) => {
    if (m !== 'research') m = 'visitor';   // two modes: visitor and research
    G.mode = m; store.set('gz-mode', m);
    $('sMode').textContent = m === 'research' ? 'Research' : m === 'kids' ? 'Kids' : 'Visitor';
    $('modeSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m));
    if (G.quests?.currentInfo) ui.info(G.quests.currentInfo);
  };
  G.setMode(G.mode);
  $('modeSeg').querySelectorAll('button').forEach((b) => b.onclick = () => G.setMode(b.dataset.mode));
  $('sMode').onclick = () => G.setMode(G.mode === 'research' ? 'visitor' : 'research');
  $('sQual').textContent = G.quality === 'low' ? 'Low' : 'High';
  $('sQual').onclick = () => { store.set('gz-quality', G.quality === 'low' ? 'high' : 'low'); location.reload(); };
  // route cards choose where you start
  const cards = $('startSeg').querySelectorAll('.route');
  const setStart = (s) => { G.start = s; cards.forEach((b) => b.setAttribute('aria-pressed', b.dataset.start === s)); };
  setStart(G.start); cards.forEach((b) => b.onclick = () => { setStart(b.dataset.start); location.hash = '#/explore'; });   // one click opens that chapter
  document.querySelectorAll('[data-act=explore]').forEach((b) => b.onclick = () => { if (!G.spawned) G.start = 'gate'; location.hash = '#/explore'; });   // the whole story, from the gate
  document.querySelectorAll('[data-act=vr]').forEach((b) => b.onclick = () => { closeDrawer(); openVR(); });
  document.querySelectorAll('[data-act=ar]').forEach((b) => b.onclick = () => { closeDrawer(); openAR(); });
  document.querySelectorAll('[data-act=help]').forEach((b) => b.onclick = () => { closeDrawer(); openPause('help'); });
  document.querySelectorAll('[data-act=settings]').forEach((b) => b.onclick = () => { closeDrawer(); openPause('settings'); });
  document.querySelectorAll('[data-close]').forEach((b) => b.onclick = () => b.closest('.modal').hidden = true);
  document.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => { location.hash = b.dataset.go; });
  $('pauseTabs').querySelectorAll('button').forEach((b) => b.onclick = () => openPause(b.dataset.tab));
  $('helpBtn').onclick = () => openPause('help');
  $('menuBtn').onclick = () => ($('drawer').classList.contains('open') ? closeDrawer() : openDrawer());
  $('drawerClose').onclick = closeDrawer;
  $('dTravel').onclick = () => { $('travelList').hidden = !$('travelList').hidden; };
  $('travelList').innerHTML = PLACES.map(([n], i) => `<button data-i="${i}">${n}</button>`).join('');
  $('travelList').querySelectorAll('button').forEach((b) => b.onclick = () => G.travel(+b.dataset.i));
  $('aMenu').onclick = () => openPause('settings');
  $('objChip').onclick = () => { location.hash = '#/map'; };
  $('resume').onclick = closePause;
  $('restart').onclick = () => { G.quests.reset(); store.set('gz-coach', ''); location.hash = '#/'; location.reload(); };
  $('aLight').onclick = G.toggleLantern;
  $('aPick').onclick = () => useHover(null);
  $('skip').onclick = () => endIntro();
  // sound is muted by default (brief); offer it once, clearly, as the visitor arrives


  $('vrGo').onclick = enterVR;
  $('arGo').onclick = enterAR;
  addEventListener('hashchange', route);
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); grade.uniforms.uAspect.value = innerWidth / innerHeight; if (location.hash === '#/map') drawMapPage(); });
  $('placeList').innerHTML = PLACES.map(([n, x, z], i) => `<button data-i="${i}">${n}<span>${Math.round(Math.hypot(x - G.player.pos.x, z - G.player.pos.z))} m</span></button>`).join('');
  $('placeList').querySelectorAll('button').forEach((b) => {
    b.onclick = () => { const p = PLACES[+b.dataset.i]; G.waypoint = { x: p[1], z: p[2], name: p[0] }; ui.toast('Waypoint set', p[0], 'Follow the ◇ on your compass.'); drawMapPage(); };
    b.ondblclick = () => G.travel(+b.dataset.i);
  });
  // coach marks (onboarding, first visit)
  const COACH = [
    ['Look around', 'Click the scene to look with the mouse, or drag. On a phone, drag with one finger.', ['Click', 'Drag']],
    ['Walk the garden', 'Walk with W A S D. Hold Shift to hurry, Ctrl to sneak up on shy animals.', ['W', 'A', 'S', 'D', 'Shift']],
    ['Record · use · find your way', 'Hold Q on an animal to record it. Press E to pick things up, talk to visitors or light a lantern. The chip at the top always points to your next task.', ['Q', 'E', 'M', 'H']],
  ];
  let ci = 0;
  const showCoach = () => {
    const [t, p, keys] = COACH[ci]; $('coachK').textContent = `${ci + 1} of ${COACH.length}`; $('coachT').textContent = t; $('coachP').textContent = p;
    $('coachKeys').innerHTML = keys.map((k) => `<kbd>${k}</kbd>`).join(''); [...$('coachSteps').children].forEach((el, i) => el.classList.toggle('on', i <= ci));
    $('coachNext').textContent = ci === COACH.length - 1 ? 'Start' : 'Next';
  };
  G.startCoach = () => { if (store.get('gz-coach', '') === 'done' || G.player.xr) return; ci = 0; showCoach(); $('coach').hidden = false; G.player.enabled = false; };
  const endCoach = () => { $('coach').hidden = true; store.set('gz-coach', 'done'); if (location.hash === '#/explore') G.player.enabled = true; setTimeout(() => ui.sub(G.quests.objective().text, 4), 300); };
  $('coachNext').onclick = () => { if (++ci >= COACH.length) endCoach(); else showCoach(); };
  $('coachSkip').onclick = endCoach;

  // player events
  const P = G.player;
  P.on('keydown', (k) => {
    if (k === 'KeyE' || k === 'KeyF') { if (G.quests.currentInfo?.feed && !(G.hover && G.hover.userData.kind !== 'animal')) feedFish(); else useHover(null); }
    if (k === 'KeyL') G.toggleLantern();
    if (k === 'KeyT') G.story?.toggleTorch();
    if (k === 'KeyM') location.hash = '#/map';
    if (k === 'KeyG') location.hash = '#/guide';
    if(k==='Enter'&&G.story?.step==='d-end')location.href='memory.html#again';
    if (k === 'KeyJ') journalAction();
    if (k === 'KeyX' && G.journal?.isOpen) G.journal.turn(1);
    if (k === 'KeyZ' && G.journal?.isOpen) G.journal.turn(-1);
    if (k === 'KeyH') openPause('help');
    if (k === 'Escape') ($('pause').hidden ? openPause('settings') : closePause());
    if (k === 'Tab') ui.sub(G.quests.objective().text, 3);
  });
  P.on('primary', (down) => { G.primaryDown = down; if (down) G.primaryT = performance.now(); else if (performance.now() - (G.primaryT || 0) < 300 && !(G.hover?.userData.kind === 'animal')) useHover(null); });
  P.on('unlock', () => { if (location.hash === '#/explore' && !G.introOn && $('coach').hidden && $('pause').hidden && !$('drawer').classList.contains('open')) openPause('settings'); });
  P.on('xrselect', (c, down) => {
    if (G.mr.on) { if (down) { if (!mrPlace()) mrNext(); P.haptic(c, 0.3, 40); } return; }
    c.userData.selecting = down;
    if (down && G.journal?.isOpen) {   // the laser turns the journal's pages
      const jh = G.journal.hitTest(P.setRay(c));
      if (jh) { G.journal.turn(jh.side === 'right' ? 1 : -1); c.userData.consumed = true; return; }
    }
    if (down) {
      const hit = G.xrui.hitTest(P.setRay(c));
      if (hit && G.xrui.press(hit)) { P.haptic(c, 0.2, 30); c.userData.consumed = true; return; }
      c.userData.consumed = false; c.userData.downT = performance.now();
    } else if (!c.userData.consumed && performance.now() - (c.userData.downT || 0) < 450) {
      const h = c.userData.hover;
      if (h && h.userData.kind !== 'animal') useHover(c, h);
      else if (!h && G.quests.currentInfo?.feed) feedFish();
    }
  });
  P.on('xrsqueeze', (c, down) => {
    if (!down) return;
    if (G.mr.on) { mrNext(); P.haptic(c, 0.2, 30); return; }
    if (c.userData.hand === 'left') { G.xrui.bindWrist(c.userData.grip); G.xrui.toggleWrist(); return; }
    const h = c.userData.hover; if (h && h.userData.kind === 'bottle') useHover(c, h);
  });
  P.on('xrbutton', (hand, which) => {
    if (which === 'upper' && hand === 'left' && G.journal?.have) { G.journal.toggle(); return; }
    if (which === 'upper') G.xrui.openBoard(hand === 'right' ? 'map' : 'guide');
    else G.toggleLantern();
  });
  P.on('xrstart', () => {
    renderer.shadowMap.enabled = false;
    renderer.xr.setFoveation(1);
    G.animals.xrLite = true;
    G.env.xrLite = true;
    G.cullT = 0;
    if (G.mr.on) { if (G.sound.enabled) G.sound.ensureStarted(); return; }
    G.sound.setMusicAllowed(true);
    if (G.sound.enabled) G.sound.ensureStarted();
    $('ui').style.display = 'none';
    P.enabled = true; G.home = false;
    const L = P.hands.left || P.controllers[0];
    L.userData.grip.add(G.hand); G.hand.position.set(0, -0.04, 0.02); G.hand.rotation.set(0, 0, 0); G.hand.scale.setScalar(1.3);
    if (P.hands.left) G.xrui.bindWrist(P.hands.left.userData.grip);
    if (!G.spawned) spawn();
    G.xrui.openBoard('help');
    ui.sub('Left stick: walk · Right stick: snap turn · Push right stick up and aim to teleport, then release · Left grip: wrist menu.', 8);
  });
  P.on('xrend', () => {
    G.sound.setMusicAllowed(false);
    window.speechSynthesis?.cancel();
    renderer.shadowMap.enabled = !isQuest;
    G.animals.xrLite = false;
    G.env.xrLite = isQuest;
    $('ui').style.display = '';
    camera.add(G.hand); G.hand.position.set(0.3, -0.34, -0.62); G.hand.rotation.set(0, 0, 0); G.hand.scale.setScalar(0.85);
    if (G.mr.on) G.mr.on = false;
    route();
  });
  G.goHome = () => { G.travel(0); };
  G.exitXR = () => renderer.xr.getSession()?.end();
}

// ------------------------------------------------------------------ routing
function show(id, on) { $(id).hidden = !on; }
function route() {
  const h = location.hash || '#/';
  if (renderer.xr.isPresenting) return;
  ['home', 'hud', 'guide', 'mappage', 'about'].forEach((id) => show(id, false));
  show('brand', h !== '#/explore'); show('trBtns', true); show('navpill', h === '#/' || h === '' || h === '#/about');
  if(h!=='#/explore' && G.journal?.isOpen)G.journal.toggle(false);
  $('roundDone').hidden=h!=='#/guide'||G.quests.state.rec.length<10;
  $('backGate').hidden=G.story?.step!=='collect';
  $('guideKey').hidden=!memory().farewell && !G.story?.flags?.final;
  $('roundNext').textContent=G.freeDay?'Your memories are waiting.':G.story?.step==='collect'?'Return to the keeper for your farewell.':G.story?.flags?.final?'You found the key. Read the final journal page with J.':'Follow the compass to finish Am Saber’s story.';
  G.guide?.close(); closeDrawer();
  G.home = false; G.player.enabled = false; G.paused = false; $('pause').hidden = true;
  if (h === '#/explore') { show('hud', true); if (!G.spawned) spawn(); G.player.enabled = true; if (!G.introDone) startIntro(); ui.refresh(); }
  else if (h === '#/guide') { show('guide', true); G.guide.open(G.lastRecorded); $('guideBack').href = G.spawned ? '#/explore' : '#/'; }
  else if (h === '#/map') { show('mappage', true); drawMapPage(); }
  else if (h === '#/about') { show('about', true); G.home = true; }
  else { show('home', true); G.home = true; G.heroT = G.heroT || 0; ui.refresh(); }
  if (document.pointerLockElement && h !== '#/explore') document.exitPointerLock();
}

function spawn() {
  const s = G.start; window.GZspawn = (window.GZspawn || 0) + 1;
  const spots = { gate: [0, 56, 0], savannah: [-24, 13, Math.PI / 2 - 0.2], wetlands: [riverX(-12) - 21, -12, -Math.PI / 2], canopy: [0, -26, 0] };
  const [x, z, yaw] = spots[s] || spots.gate;
  G.player.setPose(x, z, yaw); G.spawned = true;
  const act = { gate: 'prologue', wetlands: 'bridge', bridge: 'bridge', savannah: 'grotto', grotto: 'grotto', canopy: 'dawn', dawn: 'dawn' }[s] || 'prologue';
  if(s==='day'&&memory().finished){
    G.freeDay=true;G.env.setHour(10,true);G.player.setPose(1,54,-.56);G.story.keeper.root.visible=false;
    G.story.act=null;G.introDone=true;$('blink').classList.add('open');G.setLantern(false);
    ui.toast('Welcome back','Your tree is by the gate','Take a walk in daylight. Press G for your field guide.');
  } else G.story?.start(act);
}

function startIntro() {
  G.introOn = true; G.introDone = true;
  const b = $('blink'); b.classList.remove('open'); $('skip').hidden = false;
  const lines = [[0.6, 'Giza Zoo, 1891. Closed to the public since 2023.'], [3.6, 'A clear summer night. Not a cloud over Giza.'], [6.6, 'One keeper is still on his rounds.']];
  G.introTimers = lines.map(([t, s]) => setTimeout(() => ui.sub(s, 3.6), t * 1000));
  G.introTimers.push(setTimeout(() => b.classList.add('open'), 700));
  G.introTimers.push(setTimeout(endIntro, 9600));
}
function endIntro() {
  (G.introTimers || []).forEach(clearTimeout); $('blink').classList.add('open'); $('skip').hidden = true; G.introOn = false;
  if (store.get('gz-coach', '') !== 'done') G.startCoach(); else setTimeout(() => ui.sub(G.quests.objective().text, 4), 400);
}

// ------------------------------------------------------------------ map page
function drawMapPage() {
  const c = $('mapCanvas'), wrap = c.parentElement; const w = wrap.clientWidth, h = wrap.clientHeight; if (!w) return;
  c.width = w * devicePixelRatio; c.height = h * devicePixelRatio; const g = c.getContext('2d'); g.scale(devicePixelRatio, devicePixelRatio);
  g.fillStyle = '#0b1514'; g.fillRect(0, 0, w, h);
  const size = Math.min(w, h) - 30; const q = G.quests; const obj = q.objective();
  drawMap(g, (w - size) / 2, (h - size) / 2, size, { points: q.rings.map((r) => ({ x: r.p.x, z: r.p.z, seen: q.state.seen.includes(r.p.id) })), lanterns, player: G.player.pos, yaw: G.player.yaw, goal: G.waypoint || obj.goal });
  const toPx = (x, z) => [(w - size) / 2 + (x + 140) / 280 * size, (h - size) / 2 + (z + 140) / 280 * size];
  g.fillStyle = '#d6a24e';
  for (const a of G.animals.list) if (q.state.rec.includes(a.id) && a.i === 0) { const [px, py] = toPx(a.holder.position.x, a.holder.position.z); g.save(); g.translate(px, py); g.rotate(Math.PI / 4); g.fillRect(-4, -4, 8, 8); g.restore(); }
  $('placeList').querySelectorAll('button span').forEach((s, i) => { s.textContent = Math.round(Math.hypot(PLACES[i][1] - G.player.pos.x, PLACES[i][2] - G.player.pos.z)) + ' m'; });
}

// ------------------------------------------------------------------ VR / AR entry
async function openVR() {
  const modal = $('vrModal'); modal.hidden = false;
  const note = $('vrNote'), button = $('vrGo');
  button.disabled = false;
  if (!navigator.xr) {
    G.xrSupported = false;
    button.textContent = 'Preview on this device';
    note.textContent = 'Immersive VR is not available in this browser. You can still preview the same 3D world with mouse + WASD; use Meta Quest Browser over HTTPS for headset VR.';
    return;
  }
  button.disabled = true; button.textContent = 'Checking headset…'; note.textContent = '';
  const ok = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
  G.xrSupported = ok;
  button.disabled = false;
  button.innerHTML = '<svg class="ico"><use href="#i-vr"/></svg>' + (ok ? 'I’m clear — Enter VR' : 'Preview on this device');
  note.textContent = ok ? '' : 'No immersive VR headset is available in this browser. Desktop preview is ready; open this page in Meta Quest Browser over HTTPS to enter the headset.';
}
function enterDesktopPreview() {
  $('vrModal').hidden = true;
  G.mr.on = false;
  if (!G.spawned) spawn();
  if (location.hash !== '#/explore') location.hash = '#/explore';
  else { route(); G.player.enabled = true; }
  if (G.sound.enabled) G.sound.ensureStarted();
  ui.sub('Desktop preview · WASD to walk · mouse to look · enable Sound, then pause inside a glowing circle for its audio guide.', 8);
}
async function enterVR() {
  if (!navigator.xr || G.xrSupported === false) { enterDesktopPreview(); return; }
  $('vrModal').hidden = true;
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'] });
    if (G.sound.enabled) G.sound.ensureStarted();
    if (!G.spawned) spawn();
    await renderer.xr.setSession(session);
  } catch (e) {
    ui.toast('VR', 'Could not start VR', e.message || String(e));
  }
}
async function openAR() {
  const m = $('arModal'); m.hidden = false; const note = $('arNote');
  const ok = navigator.xr && await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
  $('arGo').disabled = !ok;
  note.textContent = ok ? 'Works on Meta Quest 3 / 3S with passthrough.' : 'Mixed reality needs a headset with passthrough, such as Meta Quest 3S, in the Meta Quest Browser. On a phone, use the AR button on each animal’s page.';
  if (G.lastRecorded) $('arPick').value = G.lastRecorded;
}
async function enterAR() {
  $('arModal').hidden = true;
  try {
    mrShow($('arPick').value);
    G.mr.on = true;
    const session = await navigator.xr.requestSession('immersive-ar', { optionalFeatures: ['local-floor', 'hand-tracking'] });
    G.player.rig.position.set(0, 0, 0); G.player.rig.rotation.set(0, 0, 0); G.player.rig.updateMatrixWorld(true);
    await renderer.xr.setSession(session);
    if (G.sound.enabled) G.sound.ensureStarted(); G.sound.say(G.mr.id);
    ui.sub('Point at your floor and pull the trigger to place the animal. Grip: next animal.', 6);
  } catch (e) { G.mr.on = false; ui.toast('Mixed reality', 'Could not start', e.message || String(e)); }
}

// ------------------------------------------------------------------ interaction
const _white = new THREE.Color(1, 1, 1);
const _c = new THREE.Vector3(), _s = new THREE.Sphere(), _hit = new THREE.Vector3();
function pickTarget(ray, maxAnimal = 48, maxObj = 7) {
  let best = null, bestD = 1e9;
  for (const o of G.quests.interactables) {
    if (!o.visible) continue;
    const d = o.userData; let r, far = maxObj;
    if (d.kind === 'animal') { const a = d.animal; if(!a.holder.visible||a.storyHidden) continue; _c.copy(a.holder.position); _c.y += a.dims.y * 0.5; r = Math.max(a.dims.x, a.dims.y, a.dims.z) * 0.42 + 0.2; far = maxAnimal; }
    else if (d.kind === 'lantern') { _c.copy(o.position); _c.y += 2.4; r = 1.1; far = 9; }
    else if (d.kind === 'basket') { o.getWorldPosition(_c); _c.y += 0.4; r = 0.7; }
    else if (d.kind === 'person') { _c.copy(o.position); _c.y += 0.95; r = 0.55; far = 6; }
    else if (d.kind === 'story') { o.getWorldPosition(_c); r = 0.45; far = 4.5; }
    else if (d.kind === 'swan') { _c.copy(o.position); _c.y += 0.4; r = 0.7; far = 18; }
    else { o.getWorldPosition(_c); r = d.kind === 'bottle' ? 0.45 : 0.4; }
    _s.set(_c, r);
    if (!ray.ray.intersectSphere(_s, _hit)) continue;
    const dist = _hit.distanceTo(ray.ray.origin);
    if (dist > far) continue;
    if (dist < bestD) { bestD = dist; best = o; }
  }
  return best;
}
function useHover(controller, obj = G.hover) {
  if (!obj || obj.userData.kind === 'animal') return;
  const k = obj.userData.kind;
  if (k === 'person') { const line = G.people.talk(obj.userData.person, G.player.pos); ui.sub('“' + line + '”', 5); G.sound.ui('click'); return; }
  if (k === 'story') { G.story.use(obj); return; }
  if (k === 'swan') { ui.toast('On the lake', 'Mute swans', 'Swans glide with their necks in a soft S-curve. Feed the fish and they will come over too.'); return; }
  G.quests.use(obj, controller);
}

let scan = 0;
function interact(dt) {
  const P = G.player;
  let hover = null, scanning = false, ctrl = null;
  if (P.xr) {
    for (const c of P.controllers) {
      if (!c.userData.src) continue;
      const ray = P.setRay(c);
      const ph = G.xrui.hitTest(ray) || G.journal?.hitTest(ray);
      const laser = c.getObjectByName('laser');
      if (ph) { laser.scale.z = ph.distance; c.userData.dot.visible = true; c.userData.dot.position.copy(ph.point); c.userData.hover = null; continue; }
      const h = pickTarget(ray);
      c.userData.hover = h; c.userData.dot.visible = false;
      laser.scale.z = h ? 4 : 6; laser.material.color.set(h ? 0xefe4c9 : 0xe8bb63);
      if (h && h !== c.userData.lastHover) { P.haptic(c, 0.1, 15); G.sound.ui('hover'); }
      c.userData.lastHover = h;
      if (h && (!hover || c.userData.selecting)) { hover = h; ctrl = c; }
      if (h?.userData.kind === 'animal' && c.userData.selecting && !c.userData.consumed) { scanning = true; ctrl = c; hover = h; }
    }
  } else if (location.hash === '#/explore' && !G.paused && !G.introOn && $('coach').hidden) {
    hover = pickTarget(P.setRay(null));
    scanning = hover?.userData.kind === 'animal' && (P.keys.has('KeyQ') || (G.primaryDown && performance.now() - (G.primaryT || 0) > 250));
  }
  if (hover !== G.hover) { G.hover = hover; scan = 0; }
  if (scanning) {
    const prev = scan; scan += dt / 1.4; if (Math.floor(scan * 8) !== Math.floor(prev * 8)) G.sound.ui('scan');
    if (ctrl && Math.random() < 0.3) P.haptic(ctrl, 0.08, 10);
    if (scan >= 1) { scan = 0; const a = hover.userData.animal; G.lastRecorded = a.id; G.quests.record(a); if (ctrl) P.haptic(ctrl, 0.8, 120); G.primaryDown = false; P.keys.delete('KeyQ'); }
  } else scan = Math.max(0, scan - dt * 2);
  G.scan = scan;
  return { hover, scanning };
}

// ------------------------------------------------------------------ HUD (desktop)
let hudT = 0;
function hud(dt) {
  hudT += dt; if (hudT < 0.08) return; hudT = 0;
  const P = G.player, p = P.pos;
  const d = P.viewDir; const bearing = bearingOf(d.x, d.z);
  const marks = lanterns.map((l) => ({ bearing: bearingOf(l.x - p.x, l.z - p.z), dist: Math.round(Math.hypot(l.x - p.x, l.z - p.z)), icon: l.lit ? '✦' : '◆', lit: l.lit }));
  if (G.waypoint) marks.push({ bearing: bearingOf(G.waypoint.x - p.x, G.waypoint.z - p.z), dist: Math.round(Math.hypot(G.waypoint.x - p.x, G.waypoint.z - p.z)), icon: '◇' });
  setCompass($('hudCompass'), bearing, marks);
  // objective chip with a pointing arrow
  const obj = G.quests.objective(); $('objText').textContent = obj.text;
  const goal = G.waypoint || obj.goal;
  if (goal) { const b = bearingOf(goal.x - p.x, goal.z - p.z); $('objArrow').style.transform = `rotate(${b - bearing}deg)`; $('objDist').textContent = Math.round(Math.hypot(goal.x - p.x, goal.z - p.z)) + ' m'; $('objArrow').style.opacity = 1; }
  else { $('objArrow').style.opacity = 0.35; $('objDist').textContent = ''; }
  if (G.waypoint && Math.hypot(G.waypoint.x - p.x, G.waypoint.z - p.z) < 4) { ui.toast('Arrived', G.waypoint.name, 'Waypoint cleared.'); G.waypoint = null; }
  const [name] = placeName(p.x, p.z); $('placeName').textContent = name;
  $('placeCoord').textContent = 'GZ-1 · ' + coord(p.x, p.z) + ' · ' + String(Math.round(bearing)).padStart(3, '0') + '°';
  const hr = G.env.hour; $('weather').textContent = hr < 4.8 ? 'Night · still air, crickets' : hr < 6.4 ? 'Before dawn · the birds waking' : hr < 9 ? 'Early morning · cool air' : hr < 15.6 ? 'Summer afternoon · clear sky, 34°C' : hr < 17.2 ? 'Late afternoon · dry north wind' : hr < 18.3 ? 'Golden hour · the heat lifting' : hr < 19.2 ? 'Dusk · the air cooling' : 'Night · still air, crickets';
  $('stam').style.width = (P.stamina * 100) + '%'; $('stance').textContent = P.stance;
  const ret = $('ret'), lab = $('retLabel'), h = G.hover;
  ret.classList.toggle('lock', !!h);
  $('retRing').style.strokeDasharray = `${(G.scan || 0) * 289} 999`;
  if (h) {
    const k = h.userData.kind; lab.hidden = false;
    if (k === 'animal') { const a = h.userData.animal; const rec = G.quests.state.rec.includes(a.id); lab.innerHTML = `${rec ? SPECIES[a.id].name : 'Unidentified animal'}<small><kbd>Q</kbd>hold to ${rec ? 'record again' : 'record'} · ${Math.round(a.near)} m</small>`; }
    else if (k === 'lantern') { const r = h.userData.route; const l = lanterns.find((x) => x.route === r); lab.innerHTML = `${ROUTES[r].short} lantern<small>${l.lit ? 'Burning' : G.quests.routeDone(r) ? '<kbd>E</kbd>light it' : ROUTES[r].task}</small>`; }
    else if (k === 'person') lab.innerHTML = `Visitor<small><kbd>E</kbd>talk</small>`;
    else if (k === 'swan') lab.innerHTML = `Mute swan<small><kbd>E</kbd>look</small>`;
    else lab.innerHTML = `${h.userData.label}<small>${k === 'basket' ? (G.quests.bag ? `<kbd>E</kbd>empty your bag (${G.quests.bag})` : 'Bring the bottles here') : k === 'seed' ? '<kbd>E</kbd>touch' : '<kbd>E</kbd>pick up'}</small>`;
  } else lab.hidden = true;
  $('aPick').classList.toggle('on', (!!h && h.userData.kind !== 'animal') || !!G.quests.currentInfo?.feed);
  $('aScan').classList.toggle('on', !!h && h.userData.kind === 'animal');
}

// home hero: slow cinematic shots around the residents
const SHOTS = [
  { id: 'giraffe', r: 14, h: 2.0, place: 'Savannah Plain' },
  { id: 'flamingo', r: 9, h: 1.4, place: 'Flamingo Shallows' },
  { id: 'elephant', r: 11, h: 1.8, place: 'Elephant Yard' },
  { id: 'lion', r: 9, h: 2.6, place: 'The Kopje' },
  { id: 'zebra', r: 22, h: 2.6, place: 'Savannah Plain' },
];
function heroCam(dt) {
  G.heroT += dt; const n = Math.floor(G.heroT / 11) % SHOTS.length, t = (G.heroT % 11) / 11, s = SHOTS[n];
  const a = G.animals.list.find((x) => x.id === s.id && (s.id !== 'flamingo' || x.i === 5));
  const tp = a.holder.position; const ang = n * 1.7 + 0.6 + t * 0.35;
  let cx = tp.x + Math.cos(ang) * s.r, cz = tp.z + Math.sin(ang) * s.r;
  if (s.id === 'flamingo') { cx = tp.x - 9 + t * 1.5; cz = tp.z + 4 - t * 2; }
  const rig = G.player.rig; rig.position.set(cx, Math.max(groundAt(cx, cz), WATER_Y + 0.4), cz); rig.rotation.set(0, 0, 0);
  camera.position.set(0, s.h, 0); camera.lookAt(tp.x, tp.y + a.dims.y * 0.55, tp.z);
  G.player.updateView();
  if (n !== G.heroShot) { G.heroShot = n; $('heroWho').innerHTML = `${SPECIES[s.id].name}<small>${s.place}</small>`; }
}

// ------------------------------------------------------------------ frame loop
const clock = new THREE.Clock(); let elapsed = 0;
const _cam = new THREE.Vector3();
function tick() {
  const rawDt = clock.getDelta();
  const dt = G.fixedDt || Math.min(rawDt, 0.05); elapsed += dt;   // fixedDt: deterministic stepping for tests
  // auto-lite: if this computer can't keep ~35 fps while exploring, drop the heavy extras without a reload
  if (!G.fixedDt && !G.lite && G.quality !== 'low' && !renderer.xr.isPresenting && location.hash === '#/explore' && !document.hidden) {
    const pf = G.perf || (G.perf = { t: 0, n: 0, sum: 0 }); pf.t += rawDt;
    if (pf.t > 2) { pf.n++; pf.sum += Math.min(rawDt, 0.2); }
    if (pf.n >= 150) { if (pf.sum / pf.n > 1 / 35) { G.lite = true; renderer.setPixelRatio(1); console.info('Giza Zoo: lighter mode on for smoother play'); } G.perf = { t: -1e9, n: 0, sum: 0 }; }
  }
  const P = G.player;
  if (G.mr.on && renderer.xr.isPresenting) { mrFrame(dt); renderer.render(G.mr.scene, camera); return; }
  const chk = (s) => { if (!window.GZnan && !isFinite(P.pos.x + P.pos.y + P.pos.z)) { window.GZnan = s; console.warn('NaN after', s); } };
  if (!isFinite(P.pos.x + P.pos.y + P.pos.z)) P.update(0);
  if (G.home && !P.xr) heroCam(dt); chk('hero');
  P.update(dt); chk('player');
  G.env.update(dt, P.pos, elapsed); chk('env');
  G.animals.update(dt, P.pos, P.viewDir); chk('animals');
  if (!G.story) G.people.update(dt, P.pos); chk('people');
  // Keep water motion, but batch decorative fish simulation on the headset.
  G.lakeAcc = (G.lakeAcc || 0) + dt;
  if (!P.xr || G.lakeAcc >= 1/30) { G.lake.update(G.lakeAcc, elapsed); G.lakeAcc = 0; } chk('lake');
  const { hover } = interact(dt); chk('interact');
  G.quests.update(dt, hover, G.scan); chk('quests');
  if (G.story && G.spawned && !G.home) { G.story.update(dt, camera); G.sound.storm = G.story.storm; } chk('story');
  G.journal?.update(dt, camera);
  $('openKey').hidden=G.story?.step!=='d-end'||location.hash!=='#/explore'||!$('pause').hidden;

  // draw distance: the low setting and the headset skip trees hidden in the night fog
  G.cullT = (G.cullT || 0) - dt;
  if (G.cullT <= 0) {
    G.cullT = 0.35; const R = P.xr ? 48 : G.quality === 'low' ? 56 : G.lite ? 80 : 150; cullFlora(P.pos, R);
    // animals and single props beyond the fog are not drawn either (story-hidden animals stay hidden)
    const RA2 = (R + 20) ** 2;
    for (const a of G.animals.list) { const h = a.holder.position; a.holder.visible = !a.storyHidden && ((h.x - P.pos.x) ** 2 + (h.z - P.pos.z) ** 2 < RA2); }
    if (R < 1e3) for (const c of G.propsRoot.children) { if (c.userData.noCull || c.isInstancedMesh || c.children.some((k) => k.isInstancedMesh) || (c.position.x === 0 && c.position.z === 0)) continue; c.visible = (c.position.x - P.pos.x) ** 2 + (c.position.z - P.pos.z) ** 2 < RA2; }
  }
  G.card.update(dt, hover);
  G.sound.update(dt, placeName(P.pos.x, P.pos.z)[1], G.env.night || 0, G.animals);
  G.xrui.update(dt);
  G.windT = (G.windT || 0) + dt * (0.7 + 0.9 * (G.sound.gust ?? 0.6)); windUniform.value = G.windT;   // leaves move with the breeze
  playerUniform.value.set(P.pos.x, P.pos.y, P.pos.z);
  {
    const nt = G.env.night || 0, gd = THREE.MathUtils.clamp((G.env.hour - 17.4) / 1.6, 0, 1);
    const nearLake = Math.hypot(P.pos.x - LAKE.x, P.pos.z - LAKE.z) < 75;
    G.gardenAcc = (G.gardenAcc || 0) + dt;
    if (!P.xr || G.gardenAcc >= 1/30) { G.garden.update(G.gardenAcc, { P: P.pos, cam: camera, night: nt, dusk: Math.max(gd, nt), finale: !!G.quests.night, mirrorOn: nearLake && !P.xr && !G.home, groundAt: heightAt, yaw: P.rig.rotation.y }); G.gardenAcc = 0; }
  }
  G.water.userData.uni.uTime.value = elapsed;
  if (G.hand) { const u = G.hand.userData; u.light.intensity = P.lanternOn ? 1.2 + 5.2 * (G.env.night || 0) : 0; /* a warm, gentle pool of light */ u.flame.scale.x = 1 + Math.sin(elapsed * 17) * 0.08; G.hand.visible = !G.home && P.lanternOn && !(P.xr && G.journal?.isOpen); }
  const ud = G.propsRoot.userData, fc = scene.fog.color;
  for (const m of ud.farMats) m.color.copy(fc).multiplyScalar(0.82);
  // light shafts strongest in the afternoon, mist strongest at dusk
  const night = G.env.night || 0, gold = THREE.MathUtils.clamp((G.env.hour - 16) / 3, 0, 1);
  ud.rayMat.opacity = 0.14 * (1 - night) * (0.6 + 0.4 * gold); ud.rays.visible = !P.xr && ud.rayMat.opacity > 0.01;
  ud.mistMat.opacity = (0.1 + 0.18 * gold) * (1 - night * 0.8);   // morning/dusk haze, almost gone at night
  ud.mistMat.color.copy(scene.fog.color).lerp(_white, 0.45 * (1 - night));
  camera.getWorldPosition(_cam);
  ud.mist.visible = !P.xr;
  if (!P.xr) for (const m of ud.mist.children) { m.lookAt(_cam.x, m.position.y, _cam.z); m.position.y += Math.sin(elapsed * 0.3 + m.userData.phase) * 0.002; }
  if (location.hash === '#/explore' && !P.xr) hud(dt);
  if (P.xr) {
    const perf = G.questStats ||= { seconds: 0, frames: 0, fps: 0, slowFrames: 0 };
    perf.seconds += rawDt; perf.frames++; if (rawDt > 1/45) perf.slowFrames++;
    if (perf.seconds >= 2) { perf.fps = Math.round(perf.frames / perf.seconds); perf.seconds = 0; perf.frames = 0; }
  }
  if (G.noRender) return;
  if (usePost()) { grade.uniforms.uTime.value = elapsed % 100; grade.uniforms.uWarm.value = 0.4 + 0.6 * THREE.MathUtils.clamp((G.env.hour - 16) / 2.5, 0, 1); bloom.strength = 0.26 + 0.22 * (G.env.night || 0); composer.render(dt); }
  else renderer.render(scene, camera);
}
