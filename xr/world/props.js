// Built environment: gates, fences, lanterns, kiosk, boardwalks, benches, distant skyline.
import * as THREE from 'three';
import { heightAt, riverX, WATER_Y, PATHS, PLAZA, BRIDGE_Z, pathMask, LAKE, KOPJE } from './terrain.js';
import { instance, mtx, colliders, rand, rr } from './flora.js';

export const walkSurfaces = [];   // {x0,x1,z0,z1,y}
export const lanterns = [];       // {group, glass:[materials], light, route, lit}

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function place(obj, x, z, yaw = 0, s = 1, y = null) {
  const o = obj.clone(true);
  o.position.set(x, y ?? heightAt(x, z), z); o.rotation.y = yaw; o.scale.setScalar(s);
  o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return o;
}

export function buildProps(A) {
  const root = new THREE.Group(); root.name = 'props';

  // ---- main gate (Blender model) and the front railing
  const gate = place(A.gate, 0, 60, 0, 1.15); root.add(gate);
  colliders.push({ x: -5.6, z: 60, r: 0.6 }, { x: 5.6, z: 60, r: 0.6 });
  const fence = [];
  const fenceLine = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 3), yaw = -Math.atan2(z1 - z0, x1 - x0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      fence.push(mtx(x, z, 1, yaw, -0.05));
      colliders.push({ x, z, r: 1.4, fence: true });
    }
  };
  fenceLine(-70, 60, -6.5, 60); fenceLine(6.5, 60, 46, 60);
  const ring = (cx, cz, r, gap) => {
    const n = Math.round((2 * Math.PI * r) / 3);
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap))) < 0.18) continue;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      fence.push(mtx(x, z, 1, -a - Math.PI / 2, -0.05)); colliders.push({ x, z, r: 1.4, fence: true });
    }
  };
  ring(24, -100, 15, 2.6);   // elephant yard — opening faces the path
  ring(-24, -100, 13, 0.55);  // rhino paddock
  root.add(instance(A.fence, fence));

  // ---- kiosk in the plaza
  root.add(place(A.kiosk, PLAZA.x, PLAZA.z, 0.39, 1));
  colliders.push({ x: PLAZA.x, z: PLAZA.z, r: 3.1 });

  // ---- benches along the avenue and around the plaza
  const benches = [];
  for (let z = 15; z > -95; z -= 16) for (const s of [-1, 1]) { benches.push(mtx(s * 4.6, z, 1, s > 0 ? -Math.PI / 2 : Math.PI / 2)); colliders.push({ x: s * 4.6, z, r: 0.9 }); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.5; const x = PLAZA.x + Math.cos(a) * 9, z = PLAZA.z + Math.sin(a) * 9; benches.push(mtx(x, z, 1, Math.atan2(-Math.cos(a), -Math.sin(a)))); colliders.push({ x, z, r: 0.9 }); }
  root.add(instance(A.bench, benches));

  // ---- the Nile bridge + flamingo jetty (walkable)
  const bw = [];
  const bx0 = riverX(BRIDGE_Z) - 17, bx1 = riverX(BRIDGE_Z) + 11, deckY = WATER_Y + 0.62;
  for (let x = bx0; x < bx1; x += 4) bw.push(new THREE.Matrix4().compose(v3(x + 2, deckY, BRIDGE_Z), new THREE.Quaternion(), v3(1, 1, 1)));
  walkSurfaces.push({ x0: bx0 - 0.5, x1: bx1 + 0.5, z0: BRIDGE_Z - 1, z1: BRIDGE_Z + 1, y: deckY + 0.03 });
  const jz = -40, jx0 = riverX(jz) - 19.5;
  { const bridgeBoards = instance(A.boardwalk, bw); bridgeBoards.traverse((o) => { o.userData.bridgeBoard = true; }); root.add(bridgeBoards); }
  const jw = [];
  for (let i = 0; i < 3; i++) jw.push(new THREE.Matrix4().compose(v3(jx0 + 2 + i * 4, deckY, jz), new THREE.Quaternion(), v3(1, 1, 1)));
  walkSurfaces.push({ x0: jx0, x1: jx0 + 12, z0: jz - 1, z1: jz + 1, y: deckY + 0.03 });
  root.add(instance(A.boardwalk, jw));
  // rescue basket at the bridge head
  const basket = place(A.basket, bx0 + 1.2, BRIDGE_Z + 2.4, 0, 1.3); basket.name = 'basket'; root.add(basket);

  // ---- lanterns: decorative along every path + three mission lanterns
  const deco = [];
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1]; const L = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / L, nz = (bx - ax) / L;
    for (let d = 8; d < L; d += 18) {
      const t = d / L, side = (Math.floor(d / 18) % 2) ? 1 : -1, off = (Math.abs(ax) < 1 && Math.abs(bx) < 1) ? 4.3 : 2.6;
      const x = ax + (bx - ax) * t + nx * off * side, z = az + (bz - az) * t + nz * off * side;
      if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < 4) continue;
      deco.push({ x, z });
    }
  }
  const decoGroup = new THREE.Group(); decoGroup.name = 'decoLanterns';
  const decoGlass = new THREE.MeshStandardMaterial({ color: 0xffe0a8, emissive: 0xffb050, emissiveIntensity: 0, roughness: 0.2 });
  const glow = makeGlowSprite();
  const glows = [];
  const decoList = [];
  const poolGeo = new THREE.PlaneGeometry(9, 9); poolGeo.rotateX(-Math.PI / 2);
  const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  deco.forEach(({ x, z }, i) => {
    const l = place(A.lantern, x, z, rand() * 6.28, 1);
    const glass = decoGlass.clone();
    l.traverse((c) => { if (c.isMesh && c.material.name === 'LanternGlass') c.material = glass; });
    decoGroup.add(l); colliders.push({ x, z, r: 0.3 });
    const s = glow.clone(); s.position.set(x, heightAt(x, z) + 3.2, z); s.scale.setScalar(2.2); s.material = glow.material.clone(); glows.push(s); decoGroup.add(s);
    // warm pool of light on the path below the lamp
    const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: poolTex, color: 0xff9a48, blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false }));
    pool.position.set(x, heightAt(x, z) + 0.07, z); pool.visible = false; pool.renderOrder = 1; decoGroup.add(pool);
    decoList.push({ i, x, z, glass, glowMat: s.material, pool, lvl: 0, on: false });
  });
  root.add(decoGroup);
  root.userData.decoList = decoList;

  const missionSpots = { savannah: [-27, 17], wetlands: [41, 15], canopy: [-3.8, -44] };
  for (const route in missionSpots) {
    const [x, z] = missionSpots[route];
    const g = place(A.lantern, x, z, 0, 1.3);
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffa53a, emissiveIntensity: 0, roughness: 0.15, transparent: true, opacity: 0.92 });
    g.traverse((c) => { if (c.isMesh && c.material.name === 'LanternGlass') c.material = glassMat; });
    const light = new THREE.PointLight(0xffb45a, 0, 22, 1.6); light.position.set(x, heightAt(x, z) + 4.2, z);
    const halo = glow.clone(); halo.material = glow.material.clone(); halo.material.opacity = 0; halo.position.copy(light.position); halo.scale.setScalar(4);
    // brass ground ring marks a mission lantern
    const ringM = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.25, 48), new THREE.MeshBasicMaterial({ color: 0xc49155, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    ringM.rotation.x = -Math.PI / 2; ringM.position.set(x, heightAt(x, z) + 0.04, z);
    root.add(g, light, halo, ringM);
    colliders.push({ x, z, r: 0.4 });
    lanterns.push({ route, group: g, glass: glassMat, light, halo, ring: ringM, x, z, lit: false });
  }

  // ---- Victorian pavilion on the lake shore (bandstand of the 1890s garden)
  if (A.pavilion) {
    const px = 20, pz = 28, yaw = Math.atan2(LAKE.x - px, LAKE.z - pz);
    root.add(place(A.pavilion, px, pz, yaw, 1.15));
    colliders.push({ x: px, z: pz, r: 0.9 });
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + 0.39; colliders.push({ x: px + Math.cos(a) * 3.3, z: pz + Math.sin(a) * 3.3, r: 0.25 }); }
  }
  // ---- green cast-iron railings: the lake promenade and the Nile embankment
  if (A.rail) {
    const rails = [];
    const seg = (x0, z0, x1, z1, y) => { const x = (x0 + x1) / 2, z = (z0 + z1) / 2, L = Math.hypot(x1 - x0, z1 - z0); rails.push(new THREE.Matrix4().compose(v3(x, y ?? Math.max(heightAt(x, z), WATER_Y + 0.25), z), new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), -Math.atan2(z1 - z0, x1 - x0)), v3(L / 3.2, 1, 1))); colliders.push({ x, z, r: 0.45 }, { x: x0, z: z0, r: 0.3 }); };
    // lake: southern promenade arc, open where the visitor feeds the fish
    const R = LAKE.r + 1.6;
    for (let a = 3.55; a < 5.95; a += 0.26) { if (Math.abs(a - 4.71) < 0.2) continue; seg(LAKE.x + Math.cos(a) * R, LAKE.z + Math.sin(a) * R, LAKE.x + Math.cos(a + 0.26) * R, LAKE.z + Math.sin(a + 0.26) * R); }
    // Nile: embankment along the west bank path, open at the bridge and the flamingo jetty
    for (let z = -60; z < 8; z += 3.2) {
      if (Math.abs(z + 1.6 - BRIDGE_Z) < 4 || Math.abs(z + 1.6 + 40) < 3) continue;
      seg(riverX(z) - 17.4, z, riverX(z + 3.2) - 17.4, z + 3.2);
    }
    root.add(instance(A.rail, rails));
  }
  // ---- weathered, mossy boulders (Poly Haven rock texture) on the kopje and by the water
  if (A.stone_moss) {
    const st = [];
    for (let i = 0; i < 16; i++) { const a = rand() * 6.28, r = rr(7, 15), x = KOPJE.x + Math.cos(a) * r, z = KOPJE.z + Math.sin(a) * r; if (pathMask(x, z) > 0.2) continue; const s = rr(0.7, 1.7); st.push(mtx(x, z, s, rand() * 6.28, -0.15 * s)); colliders.push({ x, z, r: 0.8 * s }); }
    for (let i = 0; i < 9; i++) { const a = 0.3 + rand() * 2.6, r = LAKE.r + rr(1.8, 4), x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r; const s = rr(0.5, 1.1); st.push(mtx(x, z, s, rand() * 6.28, -0.1)); colliders.push({ x, z, r: 0.75 * s }); }
    root.add(instance(A.stone_moss, st));
  }

  // ---- signposts at the forks
  const signs = [[-5, 20, 0.8], [6.5, 20, -0.6], [0, -74, 0.1], [36, 12, 2.2]];
  signs.forEach(([x, z, yaw]) => { root.add(place(A.signpost, x, z, yaw, 1)); colliders.push({ x, z, r: 0.3 }); });

  // ---- stone arches with iron gates (canopy entrance, elephant spur)
  const arches = [[0, -34, 0, 1.6], [-14.5, -48, Math.PI / 2, 1.0]];
  arches.forEach(([x, z, yaw, sc]) => {
    root.add(place(A.arch, x, z, yaw, sc));
    const off = 2.05 * sc;
    const ox = Math.cos(yaw) * off, oz = -Math.sin(yaw) * off;
    colliders.push({ x: x + ox, z: z + oz, r: 0.6 * sc }, { x: x - ox, z: z - oz, r: 0.6 * sc });
  });

  // ---- sandstone curbs along the avenue and around the plaza
  const curbs = [];
  for (let z = 52; z > -100; z -= 4) for (const sx of [-3.7, 3.7]) {
    if (z < 44 && z > 16) continue;          // plaza opening
    if (Math.abs(z + 34) < 3) continue;      // arch
    curbs.push(mtx(sx, z, 1, Math.PI / 2, -0.05));
  }
  for (let i = 0; i < 26; i++) { const a = (i + 0.5) / 26 * Math.PI * 2; if (Math.abs(Math.cos(a)) < 0.25 || Math.abs(Math.sin(a)) < 0.12) continue; const r = PLAZA.r + 0.3; curbs.push(mtx(PLAZA.x + Math.cos(a) * r, PLAZA.z + Math.sin(a) * r, 1, -a, -0.05)); }
  root.add(instance(A.curb, curbs, { shadow: false }));

  // ---- distant horizon: tree line, Giza pyramids (west) and the Cairo Tower (east)
  const far = new THREE.Group(); far.name = 'horizon';
  const farTrees = { acacia_1: [], acacia_2: [], palm_1: [] };
  for (let i = 0; i < 70; i++) {
    const a = rand() * Math.PI * 2, d = rr(150, 230), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const n = x < -40 ? (i % 2 ? 'acacia_1' : 'acacia_2') : (i % 3 ? 'acacia_2' : 'palm_1');
    farTrees[n].push(mtx(x, z, rr(1.1, 1.8)));
  }
  for (const n in farTrees) far.add(instance(A[n], farTrees[n], { shadow: false, receive: false }));
  const farMat = new THREE.MeshBasicMaterial({ color: 0xb9ad98, fog: false });
  const pyr = (x, z, s) => { const m = new THREE.Mesh(new THREE.ConeGeometry(s * 0.78, s * 0.64, 4, 1), farMat); m.position.set(x, s * 0.32 - 4, z); m.rotation.y = Math.PI / 4 + 0.15; far.add(m); };
  pyr(-720, 160, 150); pyr(-760, 260, 140); pyr(-790, 345, 75);
  const cityMat = new THREE.MeshBasicMaterial({ color: 0x9aa0a0, fog: false });
  const prof = [[0, 0], [7, 0], [5.5, 20], [4.4, 120], [6.5, 132], [9, 140], [9, 150], [5, 156], [1.2, 172], [0, 176]].map(([r, y]) => new THREE.Vector2(r, y));
  const tw = new THREE.Mesh(new THREE.LatheGeometry(prof, 16), cityMat); tw.position.set(610, -4, -230); far.add(tw);
  root.add(far);
  root.userData.farMats = [farMat, cityMat];

  // ---- light shafts under the canopy (afternoon sun through the leaves)
  const rayTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(255,230,170,0)'); gr.addColorStop(0.5, 'rgba(255,230,170,1)'); gr.addColorStop(1, 'rgba(255,230,170,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256); const v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, 'rgba(0,0,0,0.9)'); v.addColorStop(0.25, 'rgba(0,0,0,0)'); v.addColorStop(0.85, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = v; g.fillRect(0, 0, 64, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const rayMat = new THREE.MeshBasicMaterial({ map: rayTex, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const rays = new THREE.Group(); rays.name = 'rays';
  for (let i = 0; i < 22; i++) {
    const x = rr(-14, 14), z = rr(-100, 10), w = rr(0.8, 2.6), h = rr(12, 18);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), rayMat);
    m.position.set(x, heightAt(x, z) + h * 0.42, z); m.rotation.set(0, rand() * 6.28, 0.55);
    rays.add(m);
  }
  root.add(rays); root.userData.rayMat = rayMat; root.userData.rays = rays;

  // ---- low mist over the water
  const mistTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); return t; })();
  const mistMat = new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: 0.22, depthWrite: false, color: 0xf3ead8 });
  const mist = new THREE.Group(); mist.name = 'mist';
  const addMist = (x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(rr(10, 18), rr(3, 5)), mistMat); m.position.set(x, WATER_Y + rr(0.5, 1.2), z); m.userData.phase = rand() * 6.28; mist.add(m); };
  for (let z = -120; z < 120; z += 9) addMist(riverX(z) + rr(-8, 4), z);
  for (let i = 0; i < 6; i++) addMist(LAKE.x + rr(-6, 6), LAKE.z + rr(-6, 6));
  root.add(mist); root.userData.mistMat = mistMat; root.userData.mist = mist;
  return root;
}

function makeGlowSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,214,140,1)'); gr.addColorStop(0.25, 'rgba(255,170,80,0.45)'); gr.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
}
